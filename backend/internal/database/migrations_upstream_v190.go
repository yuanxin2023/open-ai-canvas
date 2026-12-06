package database

import (
	"gorm.io/gorm"
	"infinite-canvas/backend/internal/model"
)

func upstreamV190Migrations() []migration {
	return []migration{
		{version: 115, name: "drama_draft_form", checksum: "sha256:drama-draft-form-v115-20261106", apply: func(tx *gorm.DB) error {
			// 草稿的创建页表单；旧作品为空串，草稿只能在制作台开工，不能回到创建页。
			if !tx.Migrator().HasTable(&model.DramaProduction{}) || tx.Migrator().HasColumn(&model.DramaProduction{}, "DraftJSON") {
				return nil
			}
			return tx.Migrator().AddColumn(&model.DramaProduction{}, "DraftJSON")
		}},
		{version: 116, name: "email_logs_and_notifications", checksum: "sha256:email-logs-and-notifications-v116-20261106", apply: func(tx *gorm.DB) error {
			// 邮件发送记录与用户邮件订阅（消费日报，默认关闭）；只建新表。
			return tx.AutoMigrate(&model.EmailLog{}, &model.UserNotificationSetting{})
		}},
		{version: 117, name: "drama_reference_controls", checksum: "sha256:drama-reference-controls-v117", apply: func(tx *gorm.DB) error {
			for _, change := range []struct {
				entity any
				fields []string
			}{
				{&model.DramaCast{}, []string{"ImagePrompt"}},
				{&model.DramaSegment{}, []string{"ReferenceImagesJSON", "AudioCastIDsJSON"}},
			} {
				if !tx.Migrator().HasTable(change.entity) {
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
			return nil
		}},
		{version: 118, name: "ecommerce_round_history", checksum: "sha256:ecommerce-round-history-v118-20261109", apply: func(tx *gorm.DB) error {
			// Additive only: a new table plus a nullable pointer column. Existing
			// projects stay readable and are converted lazily on their next save.
			if err := tx.AutoMigrate(&model.EcommerceProject{}, &model.EcommerceRound{}); err != nil {
				return err
			}
			return nil
		}},
		{version: 119, name: "drama_cast_styles_import", checksum: "sha256:drama-cast-styles-import-v119", apply: migrateDramaCastStylesImport},
		{version: 120, name: "ark_private_asset_binding_identity", checksum: "sha256:ark-private-asset-binding-identity-v120", apply: migrateArkPrivateAssetBindingIdentity},
		{version: 121, name: "canvas_unified_text_nodes", checksum: canvasNodeModelChecksum, apply: migrateCanvasNodeModel},
		{version: 122, name: "channel_websites", checksum: "sha256:channel-websites-v122-20261110", apply: migrateChannelWebsites},
		{version: 123, name: "api_log_generation_content", checksum: "sha256:api-log-generation-content-v123", apply: migrateAPILogGenerationContent},
		{version: 124, name: "site_traffic_events", checksum: "sha256:site-traffic-events-v124-20261111", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.SiteTrafficEvent{})
		}},
		{version: 125, name: "agent_mcp_connections", checksum: "sha256:agent-mcp-connections-v125", apply: migrateAgentMCP},
		{version: 126, name: "creation_conversation_history", checksum: "sha256:creation-conversation-history-v126", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.CreationConversation{}, &model.CreationConversationMessage{}, &model.CreationConversationResource{})
		}},
		{version: 127, name: "wechat_oauth", checksum: "sha256:wechat-oauth-v127", apply: func(tx *gorm.DB) error {
			if !tx.Migrator().HasTable(&model.OAuthState{}) {
				return nil
			}
			for _, field := range []string{"Purpose", "ClientID", "ProfileJSON"} {
				if !tx.Migrator().HasColumn(&model.OAuthState{}, field) {
					if err := tx.Migrator().AddColumn(&model.OAuthState{}, field); err != nil {
						return err
					}
				}
			}
			return nil
		}},
		{version: 128, name: "mcp_tenant_boundaries", checksum: "sha256:mcp-tenant-boundaries-v128", apply: migrateMCPTenantBoundaries},
		{version: 129, name: "agent_storage_limits", checksum: "sha256:agent-storage-limits-v129", apply: migrateAgentStorageLimits},
		{version: 130, name: "image_usage_billing", checksum: "sha256:image-usage-billing-v130", apply: migrateImageUsageBilling},
		{version: 131, name: "team_workspaces", checksum: "sha256:team-workspaces-v131", apply: migrateTeamWorkspaces},
		{version: 132, name: "company_workgroups", checksum: "sha256:company-workgroups-v132", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.Team{})
		}},
		{version: 133, name: "shared_workspace_content", checksum: "sha256:shared-workspace-content-v133", apply: migrateSharedWorkspaceContent},
		{version: 134, name: "model_protocol_releases", checksum: "sha256:model-protocol-releases-v134", apply: func(tx *gorm.DB) error {
			for _, column := range []struct {
				entity any
				name   string
			}{{&model.ChannelModel{}, "ProtocolRelease"}, {&model.Task{}, "ProtocolBindingJSON"}, {&model.RouteAttempt{}, "ProtocolBindingJSON"}} {
				if !tx.Migrator().HasTable(column.entity) || tx.Migrator().HasColumn(column.entity, column.name) {
					continue
				}
				if err := tx.Migrator().AddColumn(column.entity, column.name); err != nil {
					return err
				}
			}
			if !tx.Migrator().HasTable(&model.ChannelModel{}) || tx.Migrator().HasIndex(&model.ChannelModel{}, "ProtocolRelease") {
				return nil
			}
			return tx.Migrator().CreateIndex(&model.ChannelModel{}, "ProtocolRelease")
		}},
		{version: 135, name: "cloud_agent_history_archives", checksum: "sha256:cloud-agent-history-archives-v135-20261123", apply: func(tx *gorm.DB) error {
			if err := tx.AutoMigrate(&model.CloudAgentExecution{}, &model.CloudAgentHistoryArchive{}); err != nil {
				return err
			}
			return reconcileAgentStorageUsage(tx)
		}},
		{version: 136, name: "redeem_batch_limits_and_capability_pools", checksum: "sha256:redeem-batch-limits-and-capability-pools-v136-20261125", apply: migrateRedeemBatchLimitsAndCapabilityPools},
		{version: 137, name: "drama_cast_category", checksum: "sha256:drama-cast-category-v137", apply: func(tx *gorm.DB) error {
			if !tx.Migrator().HasTable(&model.DramaCast{}) || tx.Migrator().HasColumn(&model.DramaCast{}, "Category") {
				return nil
			}
			return tx.Migrator().AddColumn(&model.DramaCast{}, "Category")
		}},
		{version: 138, name: "drama_episode_rewrite_review", checksum: "sha256:drama-episode-rewrite-review-v138", apply: func(tx *gorm.DB) error {
			if !tx.Migrator().HasColumn(&model.DramaEpisode{}, "RewriteReviewRequired") {
				if err := tx.Migrator().AddColumn(&model.DramaEpisode{}, "RewriteReviewRequired"); err != nil {
					return err
				}
			}
			if !tx.Migrator().HasColumn(&model.DramaJob{}, "RunWhilePaused") {
				return tx.Migrator().AddColumn(&model.DramaJob{}, "RunWhilePaused")
			}
			return nil
		}},
		{version: 139, name: "api_log_protocol_snapshot", checksum: "sha256:api-log-protocol-snapshot-v139", apply: migrateAPILogProtocol},
		{version: 140, name: "drama_episode_novel_dialogue_mode", checksum: "sha256:drama-episode-novel-dialogue-mode-v140", apply: func(tx *gorm.DB) error {
			if tx.Migrator().HasColumn(&model.DramaEpisode{}, "NovelDialogueMode") {
				return nil
			}
			return tx.Migrator().AddColumn(&model.DramaEpisode{}, "NovelDialogueMode")
		}},
		{version: 141, name: "drama_episode_source_windows", checksum: "sha256:drama-episode-source-windows-v141", apply: func(tx *gorm.DB) error {
			if tx.Migrator().HasColumn(&model.DramaEpisode{}, "SourceWindowsJSON") {
				return nil
			}
			return tx.Migrator().AddColumn(&model.DramaEpisode{}, "SourceWindowsJSON")
		}},
		{version: 142, name: "drama_settings_presets", checksum: "sha256:drama-settings-presets-v142", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.DramaSettingsPreset{})
		}},
		{version: 143, name: "drama_video_edit_points", checksum: "sha256:drama-video-edit-points-v143", apply: func(tx *gorm.DB) error {
			for _, column := range []struct {
				entity any
				field  string
			}{{&model.DramaSegment{}, "PromptContentDurationMs"}, {&model.DramaSegment{}, "VideoContentDurationMs"}, {&model.DramaTake{}, "ContentDurationMs"}} {
				if !tx.Migrator().HasColumn(column.entity, column.field) {
					if err := tx.Migrator().AddColumn(column.entity, column.field); err != nil {
						return err
					}
				}
			}
			return nil
		}},
		{version: 144, name: "creative_mcp_market_templates", checksum: "sha256:creative-mcp-market-templates-v144", apply: seedCreativeMCPMarketTemplates},
		{version: 145, name: "channel_catalog_provider_identity", checksum: "sha256:channel-catalog-provider-identity-v145", apply: func(tx *gorm.DB) error {
			if !tx.Migrator().HasTable(&model.ModelChannel{}) || tx.Migrator().HasColumn(&model.ModelChannel{}, "CatalogProviderID") {
				return nil
			}
			return tx.Migrator().AddColumn(&model.ModelChannel{}, "CatalogProviderID")
		}},
		{version: 146, name: "creation_history_personal_metadata", checksum: "sha256:creation-history-personal-metadata-v146", apply: func(tx *gorm.DB) error {
			for _, field := range []string{"TitleEdited", "Pinned"} {
				if !tx.Migrator().HasColumn(&model.CreationConversation{}, field) {
					if err := tx.Migrator().AddColumn(&model.CreationConversation{}, field); err != nil {
						return err
					}
				}
			}
			return nil
		}},
	}
}

func migrateAPILogGenerationContent(tx *gorm.DB) error {
	if !tx.Migrator().HasTable(&model.ApiCallLog{}) || tx.Migrator().HasColumn(&model.ApiCallLog{}, "GenerationContentJSON") {
		return nil
	}
	return tx.Migrator().AddColumn(&model.ApiCallLog{}, "GenerationContentJSON")
}

func migrateAPILogProtocol(tx *gorm.DB) error {
	for _, column := range []string{"ProtocolPluginID", "ProtocolPluginName", "ProtocolPluginVersion", "ProtocolProviderID"} {
		if !tx.Migrator().HasColumn(&model.ApiCallLog{}, column) {
			if err := tx.Migrator().AddColumn(&model.ApiCallLog{}, column); err != nil {
				return err
			}
		}
	}
	return nil
}

func migrateRedeemBatchLimitsAndCapabilityPools(tx *gorm.DB) error {
	for _, change := range []struct {
		entity  any
		columns []string
	}{
		{&model.RedeemBatch{}, []string{"one_per_user", "allowed_capability"}},
		{&model.CreditAccount{}, []string{"image_available_microcredits", "image_reserved_microcredits", "video_available_microcredits", "video_reserved_microcredits"}},
		{&model.BillingOrder{}, []string{"image_reserved_microcredits", "video_reserved_microcredits", "image_actual_microcredits", "video_actual_microcredits"}},
	} {
		if !tx.Migrator().HasTable(change.entity) {
			if err := tx.AutoMigrate(change.entity); err != nil {
				return err
			}
			continue
		}
		for _, column := range change.columns {
			if !tx.Migrator().HasColumn(change.entity, column) {
				if err := tx.Migrator().AddColumn(change.entity, column); err != nil {
					return err
				}
			}
		}
	}
	if !tx.Migrator().HasTable(&model.RedeemCode{}) {
		return tx.AutoMigrate(&model.RedeemCode{})
	}
	if !tx.Migrator().HasIndex(&model.RedeemCode{}, "idx_redeem_codes_batch_status_user") {
		return tx.Migrator().CreateIndex(&model.RedeemCode{}, "idx_redeem_codes_batch_status_user")
	}
	return nil
}
