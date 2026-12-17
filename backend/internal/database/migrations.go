package database

import (
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"infinite-canvas/backend/internal/kernel"
	"infinite-canvas/backend/internal/model"
	"infinite-canvas/backend/internal/referralcode"

	"gorm.io/gorm"
)

const CurrentSchemaVersion int64 = 157

//go:embed seed/inspirations.json
var inspirationSeedJSON []byte

const baselineSchemaChecksum = "sha256:open-ai-canvas-schema-v1-20260830"
const schemaMigrationAppliedAtIndexChecksum = "sha256:schema-migrations-applied-at-index-v2-20260830"
const assetTaxonomyCandidateIdentityChecksum = "sha256:asset-taxonomy-candidate-identity-v3-20260831-r1"
const resourceUploadKeyChecksum = "sha256:resource-upload-key-v4-20260901"
const paymentTopupChecksum = "sha256:payment-topup-v5-20260902"
const resourcePlaybackChecksum = "sha256:resource-playback-v6-20260902"
const assetLibraryFoldersChecksum = "sha256:asset-library-folders-v6-20260902"
const logicalModelActiveCodeChecksum = "sha256:logical-model-active-code-v8-20260905"
const creationRuntimeChecksum = "sha256:creation-runtime-v10-20260909"
const legacyTopupProductBenefitsChecksum = "sha256:topup-product-benefits-v16-20260916"

const postgresSchemaMigrationLockID int64 = 73123910420260830

type SchemaStatus struct {
	Current        int64 `json:"current"`
	Expected       int64 `json:"expected"`
	YingceCurrent  int64 `json:"yingceCurrent"`
	YingceExpected int64 `json:"yingceExpected"`
	Ready          bool  `json:"ready"`
}

type schemaMigration struct {
	Version   int64     `gorm:"primaryKey"`
	Name      string    `gorm:"size:160;not null"`
	Checksum  string    `gorm:"size:96;not null"`
	AppliedAt time.Time `gorm:"not null"`
}

func (schemaMigration) TableName() string { return "schema_migrations" }

type migration struct {
	version  int64
	name     string
	checksum string
	apply    func(*gorm.DB) error
}

var schemaMigrations = buildSchemaMigrationPlan()

func buildSchemaMigrationPlan() []migration {
	plan := []migration{
		{version: 1, name: "baseline_gorm_schema", checksum: baselineSchemaChecksum, apply: migrateSchemaV1},
		{version: 2, name: "schema_migrations_applied_at_index", checksum: schemaMigrationAppliedAtIndexChecksum, apply: migrateSchemaV2},
		{version: 3, name: "asset_taxonomy_candidate_identity", checksum: assetTaxonomyCandidateIdentityChecksum, apply: migrateSchemaV3},
		{version: 4, name: "resource_upload_key", checksum: resourceUploadKeyChecksum, apply: migrateSchemaV4},
		{version: 5, name: "payment_topup", checksum: paymentTopupChecksum, apply: migrateSchemaV5},
		{version: 6, name: "resource_playback_variant", checksum: resourcePlaybackChecksum, apply: migrateSchemaV6},
		{version: 7, name: "asset_library_folders", checksum: assetLibraryFoldersChecksum, apply: migrateSchemaV7},
		{version: 8, name: "logical_model_active_code", checksum: logicalModelActiveCodeChecksum, apply: migrateSchemaV8},
		{version: 9, name: "channel_presentation", checksum: "sha256:channel-presentation-v9-20260908", apply: migrateChannelPresentation},
		{version: 10, name: "creation_runtime", checksum: creationRuntimeChecksum, apply: migrateSchemaV10},
		{version: 11, name: "cloud_agent_runtime", checksum: "sha256:cloud-agent-runtime-v11-20260912", apply: func(tx *gorm.DB) error { return tx.AutoMigrate(&model.CloudAgentExecution{}) }},
		{version: 12, name: "agent_token_charge_limit", checksum: "sha256:agent-token-charge-limit-v12-20260913", apply: migrateSchemaV12},
		{version: 13, name: "cloud_agent_canvas_mutation", checksum: "sha256:cloud-agent-canvas-mutation-v13-20260913", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.CloudAgentCanvasMutation{})
		}},
		{version: 14, name: "cloud_agent_recovery_control", checksum: "sha256:cloud-agent-recovery-control-v14", apply: migrateSchemaV14},
		{version: 15, name: "agent_profiles", checksum: "sha256:agent-profiles-v15-20260914", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.AgentProfile{})
		}},
		{version: 16, name: "agent_lessons", checksum: "sha256:agent-lessons-v16-20260917", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.AgentLesson{})
		}},
		{version: 17, name: "agent_lessons_owner_index", checksum: "sha256:agent-lessons-owner-index-v17-20260917", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.AgentLesson{})
		}},
		{version: 18, name: "agent_memory_settings", checksum: "sha256:agent-memory-settings-v18-20260917", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.AgentMemorySetting{})
		}},
		{version: 19, name: "payment_plugin_version", checksum: "sha256:payment-plugin-version-v19-20260917", apply: migrateSchemaV19},
		{version: 20, name: "banner_announcements", checksum: "sha256:banner-announcements-v20-20260917", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.BannerAnnouncement{})
		}},
		{version: 21, name: "banner_announcement_title_runs", checksum: "sha256:banner-announcement-title-runs-v21-20260917", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.BannerAnnouncement{})
		}},
		{version: 22, name: "banner_announcement_notice_type", checksum: "sha256:banner-announcement-notice-type-v22-20260917", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.BannerAnnouncement{})
		}},
		{version: 23, name: "canvas_revision_history", checksum: "sha256:canvas-revision-history-v23-20260918", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.CanvasProject{}, &model.CanvasSnapshot{}, &model.CanvasSnapshotResource{})
		}},
		{version: 24, name: "topup_product_benefits", checksum: legacyTopupProductBenefitsChecksum, apply: func(tx *gorm.DB) error {
			if tx.Migrator().HasColumn(&model.TopupProduct{}, "Benefits") {
				return nil
			}
			return tx.Migrator().AddColumn(&model.TopupProduct{}, "Benefits")
		}},
		{version: 25, name: "featured_inspirations", checksum: "sha256:featured-inspirations-v25-20260920", apply: migrateSchemaV25},
		{version: 26, name: "user_prompt_library", checksum: "sha256:user-prompt-library-v26-20260920", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.UserPrompt{})
		}},
		{version: 27, name: "inspiration_cover_dimensions", checksum: "sha256:inspiration-cover-dimensions-v27-20260921", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.Inspiration{})
		}},
		{version: 28, name: "channel_model_label", checksum: "sha256:channel-model-label-v24", apply: migrateChannelModelLabel},
		{version: 29, name: "video_token_formula_snapshot", checksum: "sha256:video-token-formula-snapshot-v25", apply: migrateVideoTokenFormulaSnapshot},
		{version: 30, name: "channel_model_description", checksum: "sha256:channel-model-description-v26", apply: migrateChannelModelDescription},
		{version: 31, name: "channel_credit_cost", checksum: "sha256:channel-credit-cost-v27", apply: migrateChannelCreditCost},
		{version: 32, name: "agent_execution_journal", checksum: "sha256:agent-execution-journal-v28", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.CloudAgentExecution{}, &model.CloudAgentEventRecord{}, &model.CloudAgentMessageRecord{}, &model.Task{}, &model.BillingOrder{})
		}},
		{version: 33, name: "agent_resource_leases", checksum: "sha256:agent-resource-leases-v29-20260919", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.CloudAgentResourceLease{})
		}},
		{version: 34, name: "builtin_tools", checksum: "sha256:builtin-tools-v30", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.Tool{})
		}},
		{version: 35, name: "tool_favorites", checksum: "sha256:tool-favorites-v31", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.ToolFavorite{})
		}},
		{version: 36, name: "channel_model_tags", checksum: "sha256:channel-model-tags-v32", apply: migrateChannelModelTags},
		{version: 37, name: "user_profiles", checksum: "sha256:user-profiles-v37-20260927", apply: migrateUserProfiles},
		{version: 38, name: "user_login_names", checksum: "sha256:user-login-names-v38-20260927", apply: migrateUserLoginNames},
		{version: 39, name: "user_login_environment", checksum: "sha256:user-login-environment-v39-20260930", apply: migrateUserLoginEnvironment},
		{version: 40, name: "platform_skill_availability", checksum: "sha256:platform-skill-availability-v40-20260930", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.SkillPlatformState{}, &model.SkillCategoryPlatformState{})
		}},
		{version: 41, name: "short_login_usernames", checksum: "sha256:short-login-usernames-v41-20261001", apply: migrateShortLoginUsernames},
		{version: 42, name: "user_admin_remarks", checksum: "sha256:user-admin-remarks-v42-20261002", apply: migrateUserAdminRemarks},
		{version: 43, name: "topup_product_card_fields", checksum: "sha256:topup-product-card-fields-v43-20261002", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.TopupProduct{})
		}},
		{version: 44, name: "topup_product_accent_color", checksum: "sha256:topup-product-accent-color-v44-20261002", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.TopupProduct{})
		}},
		{version: 45, name: "scoped_admin_permissions", checksum: "sha256:scoped-admin-permissions-v45-20261002", apply: migrateScopedAdminPermissions},
		{version: 46, name: "payment_promotion_image_drafts", checksum: "sha256:payment-promotion-image-drafts-v46-20261003", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.PaymentPromotionImageDraft{})
		}},
		{version: 47, name: "scoped_redeem_funding", checksum: "sha256:scoped-redeem-funding-v47-20261003", apply: migrateScopedRedeemFunding},
		{version: 48, name: "redeem_batch_lifecycle", checksum: "sha256:redeem-batch-lifecycle-v48-20261005", apply: migrateRedeemBatchLifecycle},
		{version: 49, name: "referral_rewards", checksum: "sha256:referral-rewards-v49-20261006", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.ReferralProfile{}, &model.ReferralReward{}, &model.CreditLedgerEntry{})
		}},
		{version: 50, name: "six_character_referral_codes", checksum: "sha256:six-character-referral-codes-v50-20261006", apply: migrateSixCharacterReferralCodes},
		{version: 51, name: "user_resource_quotas", checksum: "sha256:user-resource-quotas-v51", apply: func(tx *gorm.DB) error { return tx.AutoMigrate(&model.UserResourceQuota{}) }},
	}
	plan = append(plan, upstreamV1692Migrations()...)
	plan = append(plan, mergedBusinessMigrations()...)
	plan = append(plan, upstreamV171Migrations()...)
	plan = append(plan, migration{version: 95, name: "official_inspiration_catalog", checksum: "sha256:official-inspiration-catalog-v95-20261028", apply: migrateInspirationCatalog}, migration{version: 96, name: "versioned_referral_policies", checksum: "sha256:versioned-referral-policies-v96", apply: migrateReferralPolicies})
	plan = append(plan, upstreamV1735Migrations()...)
	plan = append(plan, upstreamV1737Migrations()...)
	plan = append(plan, upstreamV181Migrations()...)
	plan = append(plan, migration{version: 113, name: "storage_grants_to_user_quota", checksum: "sha256:storage-grants-to-user-quota-v113", apply: migrateStorageGrantsToQuota}, migration{version: 114, name: "admin_resource_cleanup", checksum: "sha256:admin-resource-cleanup-v114", apply: func(tx *gorm.DB) error {
		return tx.AutoMigrate(&model.UserDataCleanupState{}, &model.UserDataCleanupEntry{})
	}})
	plan = append(plan, upstreamV190Migrations()...)
	plan = append(plan, upstreamMainMigrations()...)
	plan = append(plan,
		migration{version: 150, name: "retire_curated_inspirations", checksum: "sha256:retire-curated-inspirations-v150", apply: retireCuratedInspirations},
		migration{version: 151, name: "resource_objects", checksum: "sha256:resource-objects-v151", apply: migrateResourceObjects},
		migration{version: 152, name: "canvas_transfer", checksum: "sha256:canvas-transfer-v152", apply: migrateCanvasTransfer},
		migration{version: 153, name: "task_resource_references", checksum: "sha256:task-resource-references-v153", apply: migrateTaskResourceReferences},
		migration{version: 154, name: "payment_reconciliation_bill_import", checksum: "sha256:payment-reconciliation-bill-import-v154", apply: migratePaymentReconciliationBillImport},
		migration{version: 155, name: "database_backup_jobs", checksum: "sha256:database-backup-jobs-v155", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.DatabaseBackup{})
		}},
	)
	return append(plan, walletBalanceMigrations()...)
}

func migratePaymentReconciliationBillImport(tx *gorm.DB) error {
	for _, change := range []struct {
		entity any
		fields []string
	}{
		{&model.PaymentReconciliationRun{}, []string{"BillImportedAt", "AttemptID"}},
		{&model.PaymentReconciliationItem{}, []string{"ProviderPaidAt", "CheckedAt"}},
	} {
		if !tx.Migrator().HasTable(change.entity) {
			if err := tx.AutoMigrate(change.entity); err != nil {
				return err
			}
			continue
		}
		for _, field := range change.fields {
			if !tx.Migrator().HasColumn(change.entity, field) {
				if err := tx.Migrator().AddColumn(change.entity, field); err != nil {
					return err
				}
			}
		}
	}
	if err := tx.Exec("DROP INDEX IF EXISTS idx_payment_reconciliation_items_merchant_order_no").Error; err != nil {
		return err
	}
	if err := tx.Exec("DROP INDEX IF EXISTS idx_payment_reconciliation_items_provider_trade_no").Error; err != nil {
		return err
	}
	if tx.Dialector.Name() != "postgres" {
		return nil
	}
	return tx.Exec(`ALTER TABLE payment_reconciliation_items
		ALTER COLUMN merchant_order_no TYPE text,
		ALTER COLUMN provider_trade_no TYPE text,
		ALTER COLUMN currency TYPE text`).Error
}

func migrateSixCharacterReferralCodes(tx *gorm.DB) error {
	var profiles []model.ReferralProfile
	if err := tx.Select("user_id", "code").Find(&profiles).Error; err != nil {
		return err
	}
	reserved := make(map[string]struct{}, len(profiles)*2)
	for _, profile := range profiles {
		reserved[profile.Code] = struct{}{}
	}
	for _, profile := range profiles {
		if referralcode.Valid(profile.Code) {
			continue
		}
		var code string
		for attempt := 0; attempt < 20; attempt++ {
			candidate, err := referralcode.New()
			if err != nil {
				return err
			}
			if _, exists := reserved[candidate]; !exists {
				code = candidate
				reserved[code] = struct{}{}
				break
			}
		}
		if code == "" {
			return fmt.Errorf("无法为用户 %s 生成唯一的六位邀请码", profile.UserID)
		}
		updated := tx.Model(&model.ReferralProfile{}).Where("user_id = ? AND code = ?", profile.UserID, profile.Code).UpdateColumn("code", code)
		if updated.Error != nil {
			return updated.Error
		}
		if updated.RowsAffected != 1 {
			return fmt.Errorf("用户 %s 的邀请码在迁移时发生变化", profile.UserID)
		}
	}
	return nil
}

func migrateRedeemBatchLifecycle(tx *gorm.DB) error {
	if err := tx.AutoMigrate(&model.RedeemBatch{}); err != nil {
		return err
	}
	return tx.Exec(`UPDATE redeem_batches
		SET terminal_at = (
			SELECT MAX(redeem_codes.updated_at)
			FROM redeem_codes
			WHERE redeem_codes.batch_id = redeem_batches.id
		)
		WHERE terminal_at IS NULL
			AND EXISTS (SELECT 1 FROM redeem_codes WHERE redeem_codes.batch_id = redeem_batches.id)
			AND NOT EXISTS (
				SELECT 1 FROM redeem_codes
				WHERE redeem_codes.batch_id = redeem_batches.id AND redeem_codes.status = ?
			)`, model.RedeemCodeUnused).Error
}

func migrateScopedRedeemFunding(tx *gorm.DB) error {
	if err := tx.AutoMigrate(&model.RedeemBatch{}, &model.RedeemCode{}, &model.CreditLedgerEntry{}); err != nil {
		return err
	}
	return tx.Model(&model.RedeemBatch{}).
		Where("funding_source IS NULL OR funding_source = ''").
		Update("funding_source", model.RedeemBatchFundingPlatform).Error
}

func migrateScopedAdminPermissions(tx *gorm.DB) error {
	if err := tx.AutoMigrate(&model.User{}, &model.AdminPermissionGrant{}); err != nil {
		return err
	}
	return tx.Model(&model.User{}).
		Where("role = ? AND (admin_level IS NULL OR admin_level = '')", model.UserRoleAdmin).
		Update("admin_level", model.AdminLevelFull).Error
}

func migrateUserAdminRemarks(tx *gorm.DB) error {
	if !tx.Migrator().HasTable(&model.User{}) {
		return tx.AutoMigrate(&model.User{})
	}
	if tx.Migrator().HasColumn(&model.User{}, "AdminRemark") {
		return nil
	}
	return tx.Migrator().AddColumn(&model.User{}, "AdminRemark")
}

func migrateShortLoginUsernames(tx *gorm.DB) error {
	if err := tx.AutoMigrate(&model.User{}, &model.UserUsernameChange{}); err != nil {
		return err
	}
	var users []model.User
	if err := tx.Order("created_at asc").Find(&users).Error; err != nil {
		return err
	}
	used := make(map[string]struct{}, len(users))
	for _, user := range users {
		if user.Username != user.ID || strings.TrimSpace(user.Email) == "" {
			used[strings.ToLower(user.Username)] = struct{}{}
		}
	}
	for _, user := range users {
		if user.Username == user.ID && strings.TrimSpace(user.Email) != "" {
			candidate := ""
			for attempt := 0; attempt < 1024; attempt++ {
				value := kernel.DefaultLoginUsernameCandidate(user.Email, user.ID, attempt)
				if _, exists := used[strings.ToLower(value)]; !exists {
					candidate = value
					break
				}
			}
			if candidate == "" {
				return fmt.Errorf("为用户 %s 生成唯一短用户名失败", user.ID)
			}
			if err := tx.Model(&model.User{}).Where("id = ?", user.ID).Updates(map[string]any{
				"username": candidate, "display_name": candidate, "profile_name": candidate,
				"username_customized_at": nil,
			}).Error; err != nil {
				return err
			}
			used[strings.ToLower(candidate)] = struct{}{}
			continue
		}
		if user.UsernameCustomizedAt == nil {
			customizedAt := user.CreatedAt
			if customizedAt.IsZero() {
				customizedAt = time.Now()
			}
			if err := tx.Model(&model.User{}).Where("id = ?", user.ID).Updates(map[string]any{
				"username_customized_at": customizedAt, "display_name": user.Username, "profile_name": user.Username,
			}).Error; err != nil {
				return err
			}
		} else if err := tx.Model(&model.User{}).Where("id = ?", user.ID).Updates(map[string]any{"display_name": user.Username, "profile_name": user.Username}).Error; err != nil {
			return err
		}
	}
	return migrateUserLoginNames(tx)
}

func migrateUserLoginEnvironment(tx *gorm.DB) error {
	return tx.AutoMigrate(&model.User{}, &model.UserLoginEvent{})
}

func migrateUserProfiles(tx *gorm.DB) error {
	if err := tx.AutoMigrate(&model.User{}); err != nil {
		return err
	}
	// 旧账号首次打开个人资料时沿用原用户名；邮箱优先注册生成的内部用户名等于用户 ID，保持待填写状态。
	return tx.Exec("UPDATE users SET profile_name = username WHERE COALESCE(profile_name, '') = '' AND username <> id").Error
}

func migrateUserLoginNames(tx *gorm.DB) error {
	var duplicate struct {
		NormalizedUsername string
		Count              int64
	}
	if err := tx.Raw(`SELECT lower(username) AS normalized_username, COUNT(*) AS count FROM users GROUP BY lower(username) HAVING COUNT(*) > 1 LIMIT 1`).Scan(&duplicate).Error; err != nil {
		return fmt.Errorf("检查重复登录用户名：%w", err)
	}
	if duplicate.Count > 1 {
		return fmt.Errorf("存在大小写重复的登录用户名 %q，请先处理后再升级", duplicate.NormalizedUsername)
	}
	return tx.Exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_ci ON users(lower(username))").Error
}

func migrateSchemaV25(tx *gorm.DB) error {
	if err := tx.AutoMigrate(&model.Inspiration{}, &model.InspirationCoverDraft{}); err != nil {
		return err
	}
	var count int64
	if err := tx.Model(&model.Inspiration{}).Count(&count).Error; err != nil || count > 0 {
		return err
	}
	var rows []model.Inspiration
	if err := json.Unmarshal(inspirationSeedJSON, &rows); err != nil {
		return fmt.Errorf("解析精选灵感种子数据：%w", err)
	}
	now := time.Now().UTC()
	for index := range rows {
		rows[index].SortOrder = int64(index + 1)
		rows[index].Status = model.InspirationStatusActive
		rows[index].CreatedBy = "system"
		rows[index].UpdatedBy = "system"
		rows[index].CreatedAt = now
		rows[index].UpdatedAt = now
		encoded, err := json.Marshal(rows[index].Tags)
		if err != nil {
			return err
		}
		rows[index].TagsJSON = string(encoded)
	}
	if len(rows) != 22 {
		return fmt.Errorf("精选灵感种子数量异常：%d", len(rows))
	}
	return tx.Create(&rows).Error
}

func migrateChannelModelTags(tx *gorm.DB) error {
	if tx.Migrator().HasColumn(&model.ChannelModel{}, "Tags") {
		return nil
	}
	return tx.Migrator().AddColumn(&model.ChannelModel{}, "Tags")
}

func migrateChannelCreditCost(tx *gorm.DB) error {
	for _, entity := range []any{&model.ChannelModelPriceTier{}, &model.BillingOrder{}} {
		for _, column := range []string{"cost_configured", "cost_unit_price_microcredits", "cost_input_token_price_microcredits", "cost_output_token_price_microcredits", "cost_cached_token_price_microcredits"} {
			if !tx.Migrator().HasColumn(entity, column) {
				if err := tx.Migrator().AddColumn(entity, column); err != nil {
					return err
				}
			}
		}
	}
	for _, column := range []string{"CostBillingMode", "CostQuantity", "CostVideoFormulaTokens"} {
		if !tx.Migrator().HasColumn(&model.BillingOrder{}, column) {
			if err := tx.Migrator().AddColumn(&model.BillingOrder{}, column); err != nil {
				return err
			}
		}
	}
	return nil
}

func migrateChannelModelDescription(tx *gorm.DB) error {
	if tx.Migrator().HasColumn(&model.ChannelModel{}, "Description") {
		return nil
	}
	return tx.Migrator().AddColumn(&model.ChannelModel{}, "Description")
}

func migrateVideoTokenFormulaSnapshot(tx *gorm.DB) error {
	for _, field := range []string{"VideoFormulaTokens", "UsageSource"} {
		if !tx.Migrator().HasColumn(&model.BillingOrder{}, field) {
			if err := tx.Migrator().AddColumn(&model.BillingOrder{}, field); err != nil {
				return fmt.Errorf("增加视频 Token 结算字段 %s：%w", field, err)
			}
		}
	}
	return nil
}

func migrateChannelModelLabel(tx *gorm.DB) error {
	if tx.Migrator().HasColumn(&model.ChannelModel{}, "ChannelLabel") {
		return nil
	}
	return tx.Migrator().AddColumn(&model.ChannelModel{}, "ChannelLabel")
}

func migrateSchemaV14(tx *gorm.DB) error {
	if err := tx.AutoMigrate(&model.CloudAgentExecution{}); err != nil {
		return err
	}
	// Keep cancellation recoverable for executions admitted before this schema.
	// Bound memory while retaining the migration transaction's all-or-nothing semantics.
	after := ""
	for {
		var runs []model.CloudAgentExecution
		if err := tx.Where("id > ? AND status <> ?", after, "completed").Order("id ASC").Limit(100).Find(&runs).Error; err != nil {
			return err
		}
		if len(runs) == 0 {
			return nil
		}
		for _, run := range runs {
			var state struct {
				Request struct {
					CanvasID string `json:"canvasId"`
				} `json:"request"`
				ActiveTaskID string `json:"activeTaskId"`
				MediaTaskID  string `json:"mediaTaskId"`
			}
			// The root task ID is always a safe cancellation anchor. If an old
			// transcript is damaged, retain a durable warning and cancel that
			// root task during recovery instead of blocking the whole deployment.
			updates := map[string]any{"active_task_id": run.ID}
			if err := json.Unmarshal([]byte(run.StateJSON), &state); err != nil {
				updates["failure_message"] = "旧 Agent 运行记录损坏，已保留根任务并进入安全收尾；请核对任务中心"
			} else {
				updates["canvas_id"] = state.Request.CanvasID
				if state.ActiveTaskID != "" {
					updates["active_task_id"] = state.ActiveTaskID
				}
				updates["media_task_id"] = state.MediaTaskID
			}
			if run.Status == "cancelled" || run.Status == "failed" {
				updates["cleanup_pending"] = true
			}
			if err := tx.Model(&model.CloudAgentExecution{}).Where("id = ?", run.ID).Updates(updates).Error; err != nil {
				return err
			}
			after = run.ID
		}
	}
}

func migrateChannelPresentation(tx *gorm.DB) error {
	for _, column := range []struct {
		model any
		field string
	}{{&model.ModelChannel{}, "PublicAlias"}, {&model.ModelChannel{}, "SortOrder"}, {&model.ChannelModel{}, "SortOrder"}} {
		if !tx.Migrator().HasColumn(column.model, column.field) {
			if err := tx.Migrator().AddColumn(column.model, column.field); err != nil {
				return err
			}
		}
	}
	return nil
}

func migrationsForDatabase(db *gorm.DB) ([]migration, error) {
	plan := append([]migration(nil), schemaMigrations...)
	var appliedV24 schemaMigration
	err := db.First(&appliedV24, "version = ?", 24).Error
	if err == nil {
		localExpected := schemaMigrations[23]
		upstreamPlan := upstreamFirstMigrationPlan()
		upstreamExpected := upstreamPlan[23]
		switch {
		case migrationRecordMatches(appliedV24, localExpected):
		case migrationRecordMatches(appliedV24, upstreamExpected):
			plan = upstreamPlan
		default:
			return nil, fmt.Errorf("数据库迁移 24 不属于已知本地或官方谱系：记录为 %s（%s）", appliedV24.Name, appliedV24.Checksum)
		}
	} else if !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, fmt.Errorf("读取数据库迁移 24：%w", err)
	}
	plan, err = walletFirstMigrationPlan(db, plan)
	if err != nil {
		return nil, err
	}

	var applied schemaMigration
	err = db.First(&applied, "version = ?", 6).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return plan, nil
	}
	if err != nil {
		return nil, fmt.Errorf("读取数据库迁移 6：%w", err)
	}
	if applied.Name != "asset_library_folders" {
		return plan, nil
	}
	legacy := migration{version: 6, name: "asset_library_folders", checksum: assetLibraryFoldersChecksum, apply: migrateSchemaV7}
	if err := validateMigrationRecord(applied, legacy); err != nil {
		return nil, err
	}
	for index, item := range plan {
		switch item.version {
		case 6:
			plan[index] = legacy
		case 7:
			plan[index] = migration{version: 7, name: "resource_playback_variant", checksum: resourcePlaybackChecksum, apply: migrateSchemaV6}
		}
	}
	return plan, nil
}

func upstreamFirstMigrationPlan() []migration {
	plan := append([]migration(nil), schemaMigrations...)
	for index := range plan {
		plan[index].version = upstreamFirstMigrationVersion(plan[index].version)
	}
	sort.Slice(plan, func(i, j int) bool { return plan[i].version < plan[j].version })
	return plan
}

func migrationRecordMatches(applied schemaMigration, expected migration) bool {
	return applied.Name == expected.name && applied.Checksum == expected.checksum
}

func migrateSchemaV2(tx *gorm.DB) error {
	return tx.Exec("CREATE INDEX IF NOT EXISTS idx_schema_migrations_applied_at ON schema_migrations (applied_at)").Error
}

func migrateSchemaV3(tx *gorm.DB) error {
	if err := tx.AutoMigrate(&model.ProjectAssetCandidate{}); err != nil {
		return fmt.Errorf("扩展资产候选身份字段：%w", err)
	}
	if err := tx.Exec("UPDATE assets SET category = 'prop' WHERE category IN ('wardrobe', 'weapon', 'accessory')").Error; err != nil {
		return fmt.Errorf("合并资产道具分类：%w", err)
	}
	if err := tx.Exec("UPDATE assets SET category = 'material' WHERE category = 'style' OR (category = 'other' AND kind IN ('image', 'video', 'audio', 'model'))").Error; err != nil {
		return fmt.Errorf("迁移资产素材分类：%w", err)
	}
	if err := tx.Exec("UPDATE project_asset_candidates SET category = 'prop' WHERE category IN ('wardrobe', 'weapon', 'accessory')").Error; err != nil {
		return fmt.Errorf("合并候选道具分类：%w", err)
	}
	if err := tx.Exec("UPDATE project_asset_candidates SET category = 'material' WHERE category = 'style'").Error; err != nil {
		return fmt.Errorf("迁移候选素材分类：%w", err)
	}
	var candidates []model.ProjectAssetCandidate
	if err := tx.Order("created_at asc, id asc").Find(&candidates).Error; err != nil {
		return fmt.Errorf("读取资产候选身份：%w", err)
	}
	seenPending := make(map[string]string, len(candidates))
	for _, candidate := range candidates {
		nameKey := model.AssetCandidateNameKey(candidate.Name)
		updates := map[string]any{"name_key": nameKey}
		identity := candidate.ProjectID + ":" + string(candidate.Category) + ":" + nameKey
		if candidate.Status == "pending_confirmation" && nameKey != "" {
			if _, exists := seenPending[identity]; exists {
				updates["status"] = "ignored"
			} else {
				seenPending[identity] = candidate.ID
			}
		}
		if err := tx.Model(&model.ProjectAssetCandidate{}).Where("id = ?", candidate.ID).Updates(updates).Error; err != nil {
			return fmt.Errorf("回填资产候选身份 %s：%w", candidate.ID, err)
		}
	}
	return tx.Exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_project_asset_candidates_pending_identity ON project_asset_candidates(project_id, category, name_key) WHERE status = 'pending_confirmation' AND name_key <> ''").Error
}

func migrateSchemaV4(tx *gorm.DB) error {
	if !tx.Migrator().HasTable(&model.Resource{}) {
		return fmt.Errorf("资源表不存在")
	}
	if !tx.Migrator().HasColumn(&model.Resource{}, "upload_key") {
		if err := tx.Migrator().AddColumn(&model.Resource{}, "UploadKey"); err != nil {
			return fmt.Errorf("增加资源上传幂等列：%w", err)
		}
	}
	if err := tx.Exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_resources_user_upload_key ON resources (user_id, upload_key)").Error; err != nil {
		return fmt.Errorf("创建资源上传幂等索引：%w", err)
	}
	return nil
}
func migrateSchemaV5(tx *gorm.DB) error {
	if err := tx.AutoMigrate(
		&model.CreditLedgerEntry{},
		&model.TopupProduct{},
		&model.PaymentProviderConfig{},
		&model.PaymentOrder{},
		&model.PaymentNotification{},
		&model.PaymentReconciliationRun{},
		&model.PaymentReconciliationItem{},
	); err != nil {
		return fmt.Errorf("创建积分支付与对账结构：%w", err)
	}
	return nil
}

func migrateSchemaV19(tx *gorm.DB) error {
	for _, value := range []any{&model.PaymentProviderConfig{}, &model.PaymentOrder{}} {
		if !tx.Migrator().HasTable(value) {
			continue
		}
		if err := addPaymentPluginVersionColumn(tx, value); err != nil {
			return err
		}
	}
	return nil
}

func addPaymentPluginVersionColumn(tx *gorm.DB, value any) error {
	if tx.Migrator().HasColumn(value, "plugin_version") {
		return nil
	}
	if err := tx.Migrator().AddColumn(value, "PluginVersion"); err != nil {
		return fmt.Errorf("增加支付插件版本列：%w", err)
	}
	return nil
}

func migrateSchemaV6(tx *gorm.DB) error {
	if !tx.Migrator().HasTable(&model.Resource{}) {
		return fmt.Errorf("资源表不存在")
	}
	if !tx.Migrator().HasColumn(&model.Resource{}, "playback_status") {
		if err := tx.Migrator().AddColumn(&model.Resource{}, "PlaybackStatus"); err != nil {
			return fmt.Errorf("增加播放副本状态列：%w", err)
		}
	}
	if !tx.Migrator().HasColumn(&model.Resource{}, "playback_object_key") {
		if err := tx.Migrator().AddColumn(&model.Resource{}, "PlaybackObjectKey"); err != nil {
			return fmt.Errorf("增加播放副本对象键列：%w", err)
		}
	}
	if !tx.Migrator().HasColumn(&model.Resource{}, "playback_error") {
		if err := tx.Migrator().AddColumn(&model.Resource{}, "PlaybackError"); err != nil {
			return fmt.Errorf("增加播放副本错误列：%w", err)
		}
	}
	return nil
}

func migrateSchemaV7(tx *gorm.DB) error {
	if err := tx.AutoMigrate(&model.Asset{}, &model.AssetFolder{}); err != nil {
		return fmt.Errorf("创建个人素材分类并扩展素材目录字段：%w", err)
	}
	return nil
}

func migrateSchemaV8(tx *gorm.DB) error {
	if !tx.Migrator().HasTable(&model.LogicalModel{}) {
		return nil
	}
	if err := tx.Exec("DROP INDEX IF EXISTS idx_logical_models_code").Error; err != nil {
		return fmt.Errorf("移除前台模型旧 code 唯一索引：%w", err)
	}
	if err := tx.Exec("CREATE UNIQUE INDEX idx_logical_models_code ON logical_models(code) WHERE archived_at IS NULL").Error; err != nil {
		return fmt.Errorf("创建前台模型活动 code 唯一索引：%w", err)
	}
	return nil
}

// migrateSchemaV10 只增加创作运行时表和任务幂等关联；旧任务的空 submission ID 必须继续合法。
func migrateSchemaV10(tx *gorm.DB) error {
	if err := tx.AutoMigrate(&model.CreationRun{}, &model.CreationSubmission{}, &model.Task{}); err != nil {
		return fmt.Errorf("创建创作运行时结构：%w", err)
	}
	return nil
}

// migrateSchemaV12 为 Agent 的 Token 计费增加最终扣费上限；旧账单保持 0，继续沿用既有按 usage 结算语义。
func migrateSchemaV12(tx *gorm.DB) error {
	if !tx.Migrator().HasTable(&model.BillingOrder{}) {
		return nil
	}
	if tx.Migrator().HasColumn(&model.BillingOrder{}, "ChargeLimitMicrocredits") {
		return nil
	}
	if err := tx.Migrator().AddColumn(&model.BillingOrder{}, "ChargeLimitMicrocredits"); err != nil {
		return fmt.Errorf("增加 Agent Token 扣费上限列：%w", err)
	}
	return nil
}

func MigrateSchema(db *gorm.DB) error {
	return db.Transaction(func(tx *gorm.DB) error {
		if tx.Dialector.Name() == "postgres" {
			if err := tx.Exec("SELECT pg_advisory_xact_lock(?)", postgresSchemaMigrationLockID).Error; err != nil {
				return fmt.Errorf("获取数据库迁移锁：%w", err)
			}
		}
		plan := append([]migration(nil), schemaMigrations...)
		if tx.Migrator().HasTable(&schemaMigration{}) {
			var err error
			plan, err = migrationsForDatabase(tx)
			if err != nil {
				return err
			}
			if err := validateAppliedMigrationRecords(tx, plan); err != nil {
				return err
			}
		} else if err := tx.AutoMigrate(&schemaMigration{}); err != nil {
			return fmt.Errorf("初始化数据库迁移记录：%w", err)
		}
		for _, item := range plan {
			var applied schemaMigration
			err := tx.First(&applied, "version = ?", item.version).Error
			if err == nil {
				if err := validateMigrationRecord(applied, item); err != nil {
					return err
				}
				continue
			}
			if !errors.Is(err, gorm.ErrRecordNotFound) {
				return fmt.Errorf("读取数据库迁移 %d：%w", item.version, err)
			}
			if err := item.apply(tx); err != nil {
				return fmt.Errorf("执行数据库迁移 %d（%s）：%w", item.version, item.name, err)
			}
			record := schemaMigration{Version: item.version, Name: item.name, Checksum: item.checksum, AppliedAt: time.Now().UTC()}
			if err := tx.Create(&record).Error; err != nil {
				return fmt.Errorf("记录数据库迁移 %d：%w", item.version, err)
			}
		}
		if err := migrateOfficialAssetCatalog(tx); err != nil {
			return err
		}
		return RequireSchemaVersion(tx)
	})
}

func ReadSchemaStatus(db *gorm.DB) (SchemaStatus, error) {
	status := SchemaStatus{Expected: CurrentSchemaVersion, YingceExpected: int64(len(yingceSchemaMigrations))}
	if !db.Migrator().HasTable(&schemaMigration{}) {
		return status, nil
	}
	plan, err := migrationsForDatabase(db)
	if err != nil {
		return status, err
	}
	if err := validateAppliedMigrationRecords(db, plan); err != nil {
		return status, err
	}
	if err := db.Model(&schemaMigration{}).Select("COALESCE(MAX(version), 0)").Scan(&status.Current).Error; err != nil {
		return status, fmt.Errorf("读取数据库结构版本：%w", err)
	}
	if status.Current != status.Expected {
		return status, nil
	}
	if err := validateMigrationRecords(db); err != nil {
		return status, err
	}
	status.YingceCurrent, status.Ready, err = readOfficialAssetSchemaStatus(db)
	return status, err
}

func validateMigrationRecords(db *gorm.DB) error {
	plan, err := migrationsForDatabase(db)
	if err != nil {
		return err
	}
	for _, item := range plan {
		var applied schemaMigration
		if err := db.First(&applied, "version = ?", item.version).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return fmt.Errorf("数据库缺少迁移记录 %d（%s）", item.version, item.name)
			}
			return fmt.Errorf("读取数据库迁移 %d：%w", item.version, err)
		}
		if err := validateMigrationRecord(applied, item); err != nil {
			return err
		}
	}
	return nil
}

// Validate the entire recorded prefix before any schema/data migration. Reading a
// known old identity never grants permission to renumber an applied ledger.
func validateAppliedMigrationRecords(db *gorm.DB, plan []migration) error {
	var records []schemaMigration
	if err := db.Order("version ASC").Find(&records).Error; err != nil {
		return fmt.Errorf("读取数据库迁移账本：%w", err)
	}
	expected := make(map[int64]migration, len(plan))
	for _, item := range plan {
		expected[item.version] = item
	}
	seen := make(map[int64]bool, len(records))
	highest := int64(0)
	for _, record := range records {
		if record.Version == 16 && record.Name == "topup_product_benefits" && record.Checksum == legacyTopupProductBenefitsChecksum {
			return errors.New("检测到极旧充值权益迁移账本 16，已停止升级且未改号；请基于副本另行确认修复")
		}
		if record.Version == 51 && record.Name == workbenchToolsMigrationName && record.Checksum == legacyWorkbenchToolsMigrationChecksum {
			return errors.New("检测到极旧官方工作台迁移账本 51，已停止升级且未改号或更换校验和；不自动导入该历史")
		}
		item, exists := expected[record.Version]
		if !exists {
			if record.Version > CurrentSchemaVersion {
				return fmt.Errorf("数据库结构版本 %d 高于程序支持的 %d，拒绝使用旧程序连接新数据库", record.Version, CurrentSchemaVersion)
			}
			return fmt.Errorf("数据库存在未注册迁移 %d（%s），停止升级", record.Version, record.Name)
		}
		if seen[record.Version] {
			return fmt.Errorf("数据库迁移 %d 有重复记录，停止升级", record.Version)
		}
		if err := validateMigrationRecord(record, item); err != nil {
			return err
		}
		seen[record.Version] = true
		if record.Version > highest {
			highest = record.Version
		}
	}
	for _, item := range plan {
		if item.version <= highest && !seen[item.version] {
			return fmt.Errorf("数据库缺少迁移记录 %d（%s），停止升级并核对已有账本", item.version, item.name)
		}
	}
	return nil
}

func validateMigrationRecord(applied schemaMigration, expected migration) error {
	if applied.Name != expected.name {
		return fmt.Errorf("数据库迁移 %d 名称不一致：记录为 %s，程序期望 %s", expected.version, applied.Name, expected.name)
	}
	if applied.Checksum != expected.checksum {
		return fmt.Errorf("数据库迁移 %d 校验和不一致：记录为 %s，程序期望 %s", expected.version, applied.Checksum, expected.checksum)
	}
	return nil
}

func RequireSchemaVersion(db *gorm.DB) error {
	status, err := ReadSchemaStatus(db)
	if err != nil {
		return err
	}
	if status.Current < status.Expected {
		return fmt.Errorf("数据库结构版本过旧：当前 %d，程序要求 %d，请先执行 migrate-schema up", status.Current, status.Expected)
	}
	if status.Current > status.Expected {
		return fmt.Errorf("数据库结构版本 %d 高于程序支持的 %d，拒绝使用旧程序连接新数据库", status.Current, status.Expected)
	}
	if !status.Ready {
		return errors.New("数据库附加目录迁移未完成，请先执行 migrate-schema up")
	}
	return nil
}
