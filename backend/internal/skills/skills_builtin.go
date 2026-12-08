package skills

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"log"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	builtinAssets "infinite-canvas/backend/builtin"
	"infinite-canvas/backend/internal/kernel"
	"infinite-canvas/backend/internal/model"
	"infinite-canvas/backend/internal/repository"
)

var builtinSkillFiles = builtinAssets.FS

var builtinCoverPath = regexp.MustCompile(`^/([a-zA-Z0-9_-]+/)*[a-zA-Z0-9_-]+\.(webp|png|jpe?g|avif)$`)

var builtinSkillCovers = sync.OnceValues(func() (map[string]string, error) {
	data, err := builtinSkillFiles.ReadFile("curated/covers.json")
	if err != nil {
		return nil, err
	}
	var covers map[string]string
	if err := json.Unmarshal(data, &covers); err != nil {
		return nil, err
	}
	for skillID, cover := range covers {
		if !builtinCoverPath.MatchString(cover) {
			return nil, fmt.Errorf("内置技能 %s 的封面路径无效: %q", skillID, cover)
		}
	}
	return covers, nil
})

type builtinSkillMetadata struct {
	Name             string
	Description      string
	SkillID          string
	Version          string
	Author           string
	Owner            string
	AuthorAvatarURL  string
	Tag              string
	SortWeight       int
	Source           int
	CreatedAt        time.Time
	UpdatedAt        time.Time
	InitialLike      int64
	InitialAdded     int64
	ExtraInfo        string
	ShowcaseMediaRaw string
	DefaultDisabled  bool
}

type builtinSkillPackage struct {
	skill           model.Skill
	archive         skillPackageArchive
	defaultDisabled bool
}

// EnsureBuiltinSkills syncs embedded Markdown packages to the catalog and version tables.
// User relationships remain in their own table and are not changed by catalog updates.
func (s *Service) EnsureBuiltinSkills() error {
	packages, err := loadBuiltinSkillPackages(s.repo)
	if err != nil {
		return err
	}
	if len(packages) == 0 {
		return fmt.Errorf("内置技能目录为空")
	}
	if s.repo == nil {
		return nil
	}

	var written []string
	err = s.repo.Transaction(func(repo *repository.Repository) error {
		retained, err := repo.CheckBuiltinImageIdentities()
		if err != nil {
			return err
		}
		syncer := New(repo, s.dataDir, s.runWorkerLoop)
		for index := range retained {
			if _, _, err := syncer.skillPackageHealth(&retained[index]); err != nil {
				return fmt.Errorf("保留旧图片技能 %s 的文件包校验失败，未重建或覆盖历史: %w", retained[index].ID, err)
			}
		}
		for _, item := range packages {
			if item.skill.SourceType == "github" {
				existing, err := repo.SkillsByIDsAnyStatus([]string{item.skill.ID})
				if err != nil {
					return err
				}
				if len(existing) == 0 {
					deleted, err := repo.BuiltinSkillTombstoned(item.skill.ID)
					if err != nil {
						return err
					}
					if !deleted {
						key, err := syncer.createSeedSkill(item)
						if key != "" {
							written = append(written, filepath.Join(s.dataDir, "skill-packages", filepath.FromSlash(key)))
						}
						if err != nil {
							return err
						}
					}
				} else if current := existing[0]; current.OwnerID == item.skill.OwnerID && current.Source == item.skill.Source && current.SourceType == item.skill.SourceType {
					if err := repo.BackfillBuiltinSkillShowcase(item.skill); err != nil {
						return err
					}
					if err := repo.UpdateCuratedSkillInfo(item.skill); err != nil {
						return err
					}
				} else {
					return fmt.Errorf("精选技能 %s 与已有自定义身份冲突，未覆盖数据", item.skill.ID)
				}
				continue
			}

			if item.defaultDisabled {
				item.skill.Status = skillStatusDisabled
			}
			current, created, err := repo.EnsureBuiltinSkillRow(&item.skill)
			if err != nil {
				return err
			}
			if current == nil || (!created && current.Status != skillStatusEnabled) {
				continue
			}
			persist := func(archive skillPackageArchive) error {
				previous := current.CurrentVersionID
				err := syncer.addSkillArchiveVersion(current, archive, "builtin", "", "", "", "", false)
				if current.CurrentVersionID != "" && current.CurrentVersionID != previous {
					written = append(written, filepath.Join(s.dataDir, "skill-packages", current.ID, current.CurrentVersionID+".zip"))
				}
				return err
			}
			// A deployed legacy body needs its own immutable version before the
			// release metadata replaces it. Installed references and copies stay intact.
			if !created && current.CurrentVersionID == "" && strings.TrimSpace(current.Instruction) != "" {
				legacy, err := archiveFromMarkdown([]byte(current.Instruction), current.Name, current.Description)
				if err != nil {
					return fmt.Errorf("保留旧技能 %s 正文失败: %w", current.ID, err)
				}
				if err := persist(legacy); err != nil {
					return err
				}
			}
			contentEdited := current.AdminContentEditedAt != nil && current.CurrentVersionID != ""
			metadataChanged := current.SourceType != "builtin"
			if current.AdminInfoEditedAt == nil {
				metadataChanged = metadataChanged || current.Name != item.skill.Name || current.Description != item.skill.Description ||
					current.MarkdownURL != item.skill.MarkdownURL || current.ShowcaseMediaJSON != item.skill.ShowcaseMediaJSON || current.ExtraInfo != item.skill.ExtraInfo
				current.Name, current.Description = item.skill.Name, item.skill.Description
				current.MarkdownURL, current.ShowcaseMediaJSON, current.ExtraInfo = item.skill.MarkdownURL, item.skill.ShowcaseMediaJSON, item.skill.ExtraInfo
				if !contentEdited {
					current.UpdatedAt = item.skill.UpdatedAt
				}
			}
			if !contentEdited {
				current.Instruction = item.skill.Instruction
			}
			if contentEdited || current.ContentHash == item.archive.ContentHash && current.CurrentVersionID != "" {
				if metadataChanged {
					current.SourceType = "builtin"
					if err := repo.SaveSkill(current); err != nil {
						return err
					}
				}
			} else if err := persist(item.archive); err != nil {
				return fmt.Errorf("同步内置技能 %s 文件包失败: %w", item.skill.ID, err)
			}
		}
		return repo.RetireBuiltinSkillCatalog("skills.retired-pre-curated-catalog-v1", retiredBuiltinSkillIDs)
	})
	if err != nil {
		for _, file := range written {
			_ = os.Remove(file)
		}
	}
	return err
}

func (s *Service) createSeedSkill(item builtinSkillPackage) (string, error) {
	skill := &item.skill
	packageKey, version, files, err := s.persistSkillArchive(skill.ID, kernel.NewID(), item.archive, skill.SourceCommit)
	if err != nil {
		return "", err
	}
	version.VersionLabel = item.archive.Metadata.Version
	if version.VersionLabel == "" {
		version.VersionLabel = shortCommit(skill.SourceCommit)
	}
	applySkillArchiveVersion(skill, version, item.archive, skill.SourceType, skill.SourceURL, skill.SourceRef, skill.SourceSubdir, skill.SourceCommit, skill.AutoUpdate)
	skill.LastCheckedAt, skill.LastSyncedAt = nil, nil
	created, err := s.repo.CreateSeedSkillWithPackage(skill, version, files)
	if err != nil || !created {
		_ = os.Remove(filepath.Join(s.dataDir, "skill-packages", filepath.FromSlash(packageKey)))
		return "", err
	}
	return packageKey, nil
}

// builtinSkillAdminEdits 标记管理员改过内置技能的哪一部分；被改过的列在启动同步时保留数据库里的值。
type builtinSkillAdminEdits struct {
	info    bool
	content bool
}

func (edits builtinSkillAdminEdits) seedColumns() []string {
	// status 不在任何分组里：管理员下架的内置技能重启后保持下架，新技能插入时仍为上架。
	columns := []string{"owner_id", "author_name", "author_avatar_url", "source", "sort_weight", "is_private", "initial_like_count", "initial_added_count", "created_at"}
	if !edits.info {
		columns = append(columns, "name", "description", "tag", "markdown_url", "extra_info")
	}
	if !edits.content {
		columns = append(columns, "instruction")
	}
	if !edits.info && !edits.content {
		columns = append(columns, "updated_at")
	}
	return columns
}

func loadBuiltinSkillPackages(tombstones interface {
	BuiltinSkillTombstoned(string) (bool, error)
}) ([]builtinSkillPackage, error) {
	packages, err := loadBuiltinSkillPackagesFromFS(builtinSkillFiles, tombstones)
	if err != nil {
		return nil, err
	}
	entries, err := builtinAssets.CuratedSkills()
	if err != nil {
		return nil, err
	}
	for _, entry := range entries {
		if tombstones != nil {
			deleted, err := tombstones.BuiltinSkillTombstoned(entry.Key)
			if err != nil {
				return nil, err
			}
			if deleted {
				continue
			}
		}
		base := path.Join("curated/packages", entry.Key)
		files, err := readBuiltinSkillFiles(builtinSkillFiles, base)
		if err != nil {
			return nil, fmt.Errorf("读取行业技能 %s 失败: %w", entry.Key, err)
		}
		if len(files["LICENSE"]) == 0 {
			return nil, fmt.Errorf("行业技能 %s 缺少 LICENSE", entry.Key)
		}
		metadata := parseSkillPackageMetadata(files["SKILL.md"])
		metadata.Name, metadata.Description = entry.Name, entry.Description
		archive, err := finalizeSkillArchive(files, metadata)
		if err != nil {
			return nil, fmt.Errorf("行业技能 %s 文件包无效: %w", entry.Key, err)
		}
		source := "https://github.com/" + entry.Repo
		packages = append(packages, builtinSkillPackage{skill: model.Skill{
			ID: entry.Key, OwnerID: "yingce-system", AuthorName: strings.SplitN(entry.Repo, "/", 2)[0], Name: entry.Name, Description: entry.Description,
			Instruction: string(files["SKILL.md"]), SourceType: "github", SourceURL: source, SourceRef: entry.Ref, SourceSubdir: entry.Subdir, SourceCommit: entry.Commit,
			Status: skillStatusEnabled, Source: 3, Tag: entry.Category, AutoUpdate: true, MarkdownURL: source,
		}, archive: archive})
	}
	covers, err := builtinSkillCovers()
	if err != nil {
		return nil, err
	}
	for index := range packages {
		skill := &packages[index].skill
		cover, ok := covers[skill.ID]
		if !ok {
			return nil, fmt.Errorf("内置技能 %s 缺少展示图", skill.ID)
		}
		media, err := json.Marshal([]SkillShowcaseMedia{{Type: "image", ShowcaseURL: cover}})
		if err != nil {
			return nil, err
		}
		skill.ShowcaseMediaJSON = string(media)
	}
	return packages, nil
}

func loadBuiltinSkillPackagesFromFS(filesystem fs.FS, tombstones interface {
	BuiltinSkillTombstoned(string) (bool, error)
}) ([]builtinSkillPackage, error) {
	entries, err := fs.ReadDir(filesystem, ".")
	if err != nil {
		return nil, fmt.Errorf("读取内置技能目录失败: %w", err)
	}
	packages := make([]builtinSkillPackage, 0, len(entries))
	seen := make(map[string]struct{}, len(entries))
	for _, entry := range entries {
		if !entry.IsDir() || entry.Name() == "curated" {
			continue
		}
		skillID := strings.TrimSpace(entry.Name())
		if skillID == "" || utf8.RuneCountInString(skillID) > 80 || strings.ContainsAny(skillID, `/\\`) {
			return nil, fmt.Errorf("内置技能目录名非法: %q", entry.Name())
		}
		if _, exists := seen[skillID]; exists {
			return nil, fmt.Errorf("内置技能目录重复: %s", skillID)
		}
		seen[skillID] = struct{}{}

		base := skillID
		body, err := fs.ReadFile(filesystem, path.Join(base, "SKILL.md"))
		if err != nil {
			return nil, fmt.Errorf("读取内置技能 %s 入口文件失败: %w", skillID, err)
		}
		metadata, err := parseBuiltinSkillMetadata(body)
		if err != nil {
			return nil, fmt.Errorf("内置技能 %s 元数据无效: %w", skillID, err)
		}
		if metadata.SkillID != "" && metadata.SkillID != skillID {
			// The directory is a readable slug; skillId is the stable database key.
			stableID := metadata.SkillID
			if len(stableID) > 36 {
				return nil, fmt.Errorf("内置技能 %s 的 skillId 过长", skillID)
			}
			if stableID == "." || stableID == ".." || strings.ContainsAny(stableID, `/\`) {
				return nil, fmt.Errorf("内置技能 %s 的 skillId 非法", entry.Name())
			}
			if _, exists := seen[stableID]; exists {
				return nil, fmt.Errorf("内置技能稳定 ID 重复: %s", stableID)
			}
			seen[stableID] = struct{}{}
			skillID = stableID
		}
		if tombstones != nil {
			deleted, err := tombstones.BuiltinSkillTombstoned(skillID)
			if err != nil {
				return nil, fmt.Errorf("检查内置技能 %s 删除记录失败: %w", skillID, err)
			}
			if deleted {
				continue
			}
		}
		metadata, err = normalizeBuiltinSkillMetadata(skillID, metadata)
		if err != nil {
			return nil, err
		}

		files, err := readBuiltinSkillFiles(filesystem, base)
		if err != nil {
			return nil, fmt.Errorf("读取内置技能 %s 文件失败: %w", skillID, err)
		}
		archive, err := finalizeSkillArchive(files, skillPackageMetadata{Name: metadata.Name, Description: metadata.Description, Version: metadata.Version})
		if err != nil {
			return nil, fmt.Errorf("内置技能 %s 文件包无效: %w", skillID, err)
		}

		showcaseMedia, err := parseBuiltinShowcaseMedia(metadata.ShowcaseMediaRaw)
		if err != nil {
			log.Printf("内置技能 %s 展示媒体无效，跳过加载: %v", skillID, err)
			continue
		}
		mediaJSON, err := json.Marshal(showcaseMedia)
		if err != nil {
			return nil, err
		}
		packages = append(packages, builtinSkillPackage{
			skill: model.Skill{
				ID: skillID, OwnerID: metadata.Owner, AuthorName: metadata.Author, AuthorAvatarURL: metadata.AuthorAvatarURL,
				Name: metadata.Name, Description: metadata.Description, Instruction: string(body),
				SourceType: "builtin", Status: skillStatusEnabled, Source: metadata.Source, Tag: metadata.Tag, SortWeight: metadata.SortWeight,
				IsPrivate: false, MarkdownURL: base + "/SKILL.md", ShowcaseMediaJSON: string(mediaJSON), ExtraInfo: metadata.ExtraInfo,
				InitialLikeCount: metadata.InitialLike, InitialAddedCount: metadata.InitialAdded,
				CreatedAt: metadata.CreatedAt, UpdatedAt: metadata.UpdatedAt,
			},
			archive:         archive,
			defaultDisabled: metadata.DefaultDisabled,
		})
	}
	return packages, nil
}

func readBuiltinSkillFiles(filesystem fs.FS, base string) (map[string][]byte, error) {
	files := make(map[string][]byte)
	err := fs.WalkDir(filesystem, base, func(filePath string, item fs.DirEntry, walkErr error) error {
		if walkErr != nil || item.IsDir() {
			return walkErr
		}
		relative, err := normalizeSkillPath(strings.TrimPrefix(filePath, base+"/"))
		if err != nil {
			return err
		}
		files[relative], err = fs.ReadFile(filesystem, filePath)
		return err
	})
	return files, err
}

func parseBuiltinShowcaseMedia(raw string) ([]SkillShowcaseMedia, error) {
	items := []SkillShowcaseMedia{}
	if strings.TrimSpace(raw) == "" {
		return items, nil
	}
	if !strings.HasPrefix(strings.TrimSpace(raw), "[") {
		return nil, fmt.Errorf("showcaseMedia 必须是数组")
	}
	var entries []map[string]json.RawMessage
	if err := json.Unmarshal([]byte(raw), &entries); err != nil {
		return nil, err
	}
	for index, entry := range entries {
		for _, field := range []struct{ snake, camel string }{
			{"showcase_uri", "showcaseUri"}, {"showcase_url", "showcaseUrl"},
		} {
			legacy, exists := entry[field.snake]
			if !exists {
				continue
			}
			if current, exists := entry[field.camel]; exists {
				var a, b string
				if err := json.Unmarshal(legacy, &a); err != nil {
					return nil, err
				}
				if err := json.Unmarshal(current, &b); err != nil {
					return nil, err
				}
				if a != b {
					return nil, fmt.Errorf("showcaseMedia[%d] 的 %s 与 %s 冲突", index, field.snake, field.camel)
				}
			}
			entry[field.camel] = legacy
		}
		data, err := json.Marshal(entry)
		if err != nil {
			return nil, err
		}
		var item SkillShowcaseMedia
		if err := json.Unmarshal(data, &item); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, nil
}

func normalizeBuiltinSkillMetadata(skillID string, metadata builtinSkillMetadata) (builtinSkillMetadata, error) {
	if metadata.Owner == "" {
		metadata.Owner = "open-ai-canvas-system"
	}
	if metadata.Author == "" {
		metadata.Author = "AI 创作工作台"
	}
	if metadata.Tag == "" {
		metadata.Tag = "others"
	}
	if metadata.Source == 0 {
		metadata.Source = 3
	}
	if metadata.Source != model.SkillSourcePlatform {
		return metadata, fmt.Errorf("内置技能 %s 必须使用平台来源，不能绕过平台可用性控制", skillID)
	}
	if metadata.Version == "" {
		metadata.Version = "1.0.0"
	}
	if metadata.CreatedAt.IsZero() {
		metadata.CreatedAt = time.Now().UTC()
	}
	if metadata.UpdatedAt.IsZero() {
		metadata.UpdatedAt = metadata.CreatedAt
	}
	if metadata.Name == "" || metadata.Description == "" {
		return metadata, fmt.Errorf("内置技能 %s 缺少 name 或 description", skillID)
	}
	if _, ok := skillCategoryLabels[metadata.Tag]; !ok {
		return metadata, fmt.Errorf("内置技能 %s 分类无效: %s", skillID, metadata.Tag)
	}
	if metadata.AuthorAvatarURL != "" && !validSkillURL(metadata.AuthorAvatarURL) {
		return metadata, fmt.Errorf("内置技能 %s 作者头像地址无效", skillID)
	}
	return metadata, nil
}

func parseBuiltinSkillMetadata(body []byte) (builtinSkillMetadata, error) {
	lines := strings.Split(strings.ReplaceAll(string(body), "\r\n", "\n"), "\n")
	if len(lines) < 3 || strings.TrimSpace(lines[0]) != "---" {
		return builtinSkillMetadata{}, fmt.Errorf("缺少 frontmatter")
	}
	metadata := builtinSkillMetadata{}
	inMetadata := false
	closed := false
	for index := 1; index < len(lines); index++ {
		line := lines[index]
		if strings.TrimSpace(line) == "---" {
			closed = true
			break
		}
		trimmed := strings.TrimSpace(line)
		key, value, ok := strings.Cut(trimmed, ":")
		if !ok {
			continue
		}
		key = strings.TrimSpace(key)
		value = yamlScalar(value)
		indent := len(line) - len(strings.TrimLeft(line, " \t"))
		if indent == 0 {
			inMetadata = key == "metadata"
			switch key {
			case "name":
				metadata.Name = value
			case "description":
				metadata.Description = value
			case "skillId":
				metadata.SkillID = value
			}
			continue
		}
		if !inMetadata {
			continue
		}
		switch key {
		case "defaultDisabled":
			parsed, err := strconv.ParseBool(value)
			if err != nil {
				return builtinSkillMetadata{}, fmt.Errorf("defaultDisabled 必须是布尔值")
			}
			metadata.DefaultDisabled = parsed
		case "skillId":
			metadata.SkillID = value
		case "version":
			metadata.Version = value
		case "author":
			metadata.Author = value
		case "owner":
			metadata.Owner = value
		case "authorAvatarUrl":
			metadata.AuthorAvatarURL = value
		case "tag":
			metadata.Tag = value
		case "sortWeight":
			metadata.SortWeight, _ = strconv.Atoi(value)
		case "source":
			metadata.Source, _ = strconv.Atoi(value)
		case "createdAt":
			metadata.CreatedAt = parseBuiltinTime(value)
		case "updatedAt":
			metadata.UpdatedAt = parseBuiltinTime(value)
		case "initialLikeCount":
			metadata.InitialLike, _ = strconv.ParseInt(value, 10, 64)
		case "initialAddedCount":
			metadata.InitialAdded, _ = strconv.ParseInt(value, 10, 64)
		case "extraInfo":
			metadata.ExtraInfo = value
		case "showcaseMedia":
			metadata.ShowcaseMediaRaw = value
		}
	}
	if !closed {
		return builtinSkillMetadata{}, fmt.Errorf("frontmatter 未闭合")
	}
	return metadata, nil
}

func parseBuiltinTime(value string) time.Time {
	value = strings.TrimSpace(value)
	if value == "" {
		return time.Time{}
	}
	if milliseconds, err := strconv.ParseInt(value, 10, 64); err == nil {
		return time.UnixMilli(milliseconds)
	}
	parsed, _ := time.Parse(time.RFC3339, value)
	return parsed
}

var builtinSeedSkillIDs = sync.OnceValues(func() ([]string, error) {
	packages, err := loadBuiltinSkillPackages(nil)
	if err != nil {
		return nil, err
	}
	ids := make([]string, 0, len(packages))
	for _, item := range packages {
		ids = append(ids, item.skill.ID)
	}
	if len(ids) == 0 {
		return nil, kernel.BadAuthRequest("内置技能不能为空")
	}
	return ids, nil
})
