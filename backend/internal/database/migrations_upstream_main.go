package database

import (
	"gorm.io/gorm"
	"infinite-canvas/backend/internal/model"
)

func upstreamMainMigrations() []migration {
	return []migration{
		{version: 147, name: "drama_batch_pipeline", checksum: "sha256:drama-batch-pipeline-v147", apply: func(tx *gorm.DB) error {
			for _, field := range []struct {
				entity any
				name   string
			}{
				{&model.DramaJob{}, "AutoRetry"}, {&model.DramaJob{}, "RetryLimit"}, {&model.DramaJob{}, "NextRetryAt"},
				{&model.DramaEpisode{}, "Passthrough"}, {&model.DramaShot{}, "SourceNumber"}, {&model.DramaShot{}, "DeleteAfter"}, {&model.DramaSegment{}, "ReferenceOrderJSON"},
			} {
				if !tx.Migrator().HasColumn(field.entity, field.name) {
					if err := tx.Migrator().AddColumn(field.entity, field.name); err != nil {
						return err
					}
				}
			}
			if !tx.Migrator().HasIndex(&model.DramaShot{}, "DeleteAfter") {
				return tx.Migrator().CreateIndex(&model.DramaShot{}, "DeleteAfter")
			}
			return nil
		}},
		{version: 148, name: "discover_canvases", checksum: "sha256:discover-canvases-v148-20261205", apply: func(tx *gorm.DB) error {
			return tx.AutoMigrate(&model.DiscoverCanvas{}, &model.DiscoverCanvasLike{}, &model.DiscoverCanvasClone{})
		}},
		{version: 149, name: "channel_catalog_model_identity", checksum: "sha256:channel-catalog-model-identity-v149", apply: func(tx *gorm.DB) error {
			if !tx.Migrator().HasTable(&model.ChannelModel{}) || tx.Migrator().HasColumn(&model.ChannelModel{}, "CatalogModelKey") {
				return nil
			}
			return tx.Migrator().AddColumn(&model.ChannelModel{}, "CatalogModelKey")
		}},
	}
}
