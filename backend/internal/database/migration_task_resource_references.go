package database

import (
	"errors"
	"strings"

	"infinite-canvas/backend/internal/model"

	"gorm.io/gorm"
)

const taskResourceIndexSQLiteTrigger = `CREATE TRIGGER invalidate_task_resource_index
	AFTER UPDATE OF input_json, result_json ON tasks
	WHEN OLD.input_json IS NOT NEW.input_json OR OLD.result_json IS NOT NEW.result_json
	BEGIN
		UPDATE tasks SET resource_references_indexed = false WHERE id = NEW.id;
	END`

const taskResourceIndexPostgresBody = `
	BEGIN
		NEW.resource_references_indexed := false;
		RETURN NEW;
	END;
`

func migrateTaskResourceReferences(tx *gorm.DB) error {
	if !tx.Migrator().HasColumn(&model.Task{}, "ResourceReferencesIndexed") {
		if err := tx.Migrator().AddColumn(&model.Task{}, "ResourceReferencesIndexed"); err != nil {
			return err
		}
	}
	if err := tx.AutoMigrate(&model.TaskResourceReference{}); err != nil {
		return err
	}
	if !tx.Migrator().HasConstraint(&model.Task{}, "ResourceReferences") {
		if err := tx.Migrator().CreateConstraint(&model.Task{}, "ResourceReferences"); err != nil {
			return err
		}
	}
	if err := tx.Exec(`CREATE INDEX IF NOT EXISTS idx_tasks_pending_resource_index
		ON tasks (id) WHERE resource_references_indexed = false`).Error; err != nil {
		return err
	}
	// Legacy writers leave changed tasks unindexed so lookups still read their live JSON.
	if tx.Dialector.Name() == "postgres" {
		if err := tx.Exec(`CREATE OR REPLACE FUNCTION invalidate_task_resource_index() RETURNS trigger
			LANGUAGE plpgsql AS $$` + taskResourceIndexPostgresBody + `$$`).Error; err != nil {
			return err
		}
		if err := tx.Exec(`DROP TRIGGER IF EXISTS invalidate_task_resource_index ON tasks`).Error; err != nil {
			return err
		}
		return tx.Exec(`CREATE TRIGGER invalidate_task_resource_index
			BEFORE UPDATE OF input_json, result_json ON tasks
			FOR EACH ROW WHEN (OLD.input_json IS DISTINCT FROM NEW.input_json OR OLD.result_json IS DISTINCT FROM NEW.result_json)
			EXECUTE FUNCTION invalidate_task_resource_index()`).Error
	}
	return tx.Exec(strings.Replace(taskResourceIndexSQLiteTrigger, "CREATE TRIGGER ", "CREATE TRIGGER IF NOT EXISTS ", 1)).Error
}

// VerifyCopySchemaTriggers requires the migration-owned trigger and rejects extra triggers.
func VerifyCopySchemaTriggers(db *gorm.DB) error {
	normalize := func(sql string) string { return strings.Join(strings.Fields(sql), " ") }
	mismatch := errors.New("数据库存在额外触发器或任务素材索引触发器不匹配，拒绝转换")
	if db.Dialector.Name() == "sqlite" {
		var triggers []string
		if err := db.Raw(`SELECT sql FROM sqlite_master WHERE type = 'trigger'`).Scan(&triggers).Error; err != nil {
			return err
		}
		if len(triggers) != 1 || normalize(triggers[0]) != normalize(taskResourceIndexSQLiteTrigger) {
			return mismatch
		}
		return nil
	}

	var triggers []struct {
		Definition string
		Body       string
		Valid      bool
	}
	if err := db.Raw(`SELECT pg_get_triggerdef(t.oid) AS definition, p.prosrc AS body,
		(t.tgenabled = 'O' AND c.relname = 'tasks' AND pn.nspname = 'public'
		 AND p.proname = 'invalidate_task_resource_index' AND l.lanname = 'plpgsql'
		 AND NOT p.prosecdef AND NOT p.proisstrict AND p.proconfig IS NULL
		 AND p.provolatile = 'v' AND p.proparallel = 'u') AS valid
		FROM pg_trigger t
		JOIN pg_class c ON c.oid = t.tgrelid
		JOIN pg_namespace n ON n.oid = c.relnamespace
		JOIN pg_proc p ON p.oid = t.tgfoid
		JOIN pg_namespace pn ON pn.oid = p.pronamespace
		JOIN pg_language l ON l.oid = p.prolang
		WHERE n.nspname = 'public' AND NOT t.tgisinternal`).Scan(&triggers).Error; err != nil {
		return err
	}
	const expected = `CREATE TRIGGER invalidate_task_resource_index BEFORE UPDATE OF input_json, result_json ON public.tasks
		FOR EACH ROW WHEN (((old.input_json IS DISTINCT FROM new.input_json) OR (old.result_json IS DISTINCT FROM new.result_json)))
		EXECUTE FUNCTION invalidate_task_resource_index()`
	if len(triggers) != 1 || !triggers[0].Valid || triggers[0].Definition != normalize(expected) ||
		normalize(triggers[0].Body) != normalize(taskResourceIndexPostgresBody) {
		return mismatch
	}
	return nil
}
