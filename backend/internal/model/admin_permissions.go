package model

type AdminLevel string
type AdminPermission string

const (
	AdminLevelFull   AdminLevel = "full"
	AdminLevelScoped AdminLevel = "scoped"
)

const (
	AdminPermissionDiscoverCanvases      AdminPermission = "admin.content.discover_canvases"
	AdminPermissionTraffic               AdminPermission = "admin.analytics.traffic"
	AdminPermissionProtocols             AdminPermission = "admin.platform.protocols"
	AdminPermissionOfficialAssets        AdminPermission = "admin.content.official_assets"
	AdminPermissionMCP                   AdminPermission = "admin.settings.mcp"
	AdminPermissionAnalyticsOverview     AdminPermission = "admin.analytics.overview"
	AdminPermissionControlPreview        AdminPermission = "admin.analytics.control_preview"
	AdminPermissionAPILogs               AdminPermission = "admin.analytics.api_logs"
	AdminPermissionChannels              AdminPermission = "admin.platform.channels"
	AdminPermissionLogicalModels         AdminPermission = "admin.platform.logical_models"
	AdminPermissionPlugins               AdminPermission = "admin.platform.plugins"
	AdminPermissionSkills                AdminPermission = "admin.platform.skills"
	AdminPermissionPromptTemplates       AdminPermission = "admin.platform.prompt_templates"
	AdminPermissionWorkbenchTools        AdminPermission = "admin.platform.workbench_tools"
	AdminPermissionUsers                 AdminPermission = "admin.users.accounts"
	AdminPermissionUserGroups            AdminPermission = "admin.users.groups"
	AdminPermissionEcommerceConfig       AdminPermission = "admin.ecommerce.config"
	AdminPermissionEcommerceKnowledge    AdminPermission = "admin.ecommerce.knowledge"
	AdminPermissionCustomerService       AdminPermission = "admin.users.customer_service"
	AdminPermissionFeedbacks             AdminPermission = "admin.users.feedbacks"
	AdminPermissionAgentLessons          AdminPermission = "admin.users.agent_lessons"
	AdminPermissionProducts              AdminPermission = "admin.commerce.products"
	AdminPermissionRedeemCodes           AdminPermission = "admin.commerce.redeem_codes"
	AdminPermissionPaymentProviders      AdminPermission = "admin.finance.payment_providers"
	AdminPermissionPaymentOrders         AdminPermission = "admin.finance.payment_orders"
	AdminPermissionPaymentReconciliation AdminPermission = "admin.finance.reconciliation"
	AdminPermissionCredits               AdminPermission = "admin.finance.credits"
	AdminPermissionReferrals             AdminPermission = "admin.finance.referrals"
	AdminPermissionInspirations          AdminPermission = "admin.content.inspirations"
	AdminPermissionPoseLibrary           AdminPermission = "admin.content.pose_library"
	AdminPermissionAnnouncements         AdminPermission = "admin.content.announcements"
	AdminPermissionBannerAnnouncements   AdminPermission = "admin.content.banner_announcements"
	AdminPermissionAppearance            AdminPermission = "admin.settings.appearance"
	AdminPermissionFeatures              AdminPermission = "admin.settings.features"
	AdminPermissionDrawingEngine         AdminPermission = "admin.settings.drawing_engine"
	AdminPermissionSystemPerformance     AdminPermission = "admin.settings.system_performance"
	AdminPermissionAccess                AdminPermission = "admin.settings.access"
	AdminPermissionEmail                 AdminPermission = "admin.settings.email"
	AdminPermissionSMS                   AdminPermission = "admin.settings.sms"
	AdminPermissionArkPrivateAssets      AdminPermission = "admin.settings.ark_private_assets"
	AdminPermissionResponseInterception  AdminPermission = "admin.settings.response_interception"
	AdminPermissionThirdParty            AdminPermission = "admin.settings.third_party"
	AdminPermissionSystemUpdate          AdminPermission = "admin.settings.system_update"
	AdminPermissionStorageResources      AdminPermission = "admin.storage.resources"
	AdminPermissionRuntimePolicy         AdminPermission = "admin.storage.runtime_policy"
	AdminPermissionStorageService        AdminPermission = "admin.storage.service"
)

var AllAdminPermissions = []AdminPermission{
	AdminPermissionDiscoverCanvases,
	AdminPermissionTraffic, AdminPermissionProtocols, AdminPermissionOfficialAssets, AdminPermissionMCP,
	AdminPermissionPoseLibrary,
	AdminPermissionAnalyticsOverview, AdminPermissionControlPreview, AdminPermissionAPILogs,
	AdminPermissionChannels, AdminPermissionLogicalModels, AdminPermissionPlugins, AdminPermissionSkills, AdminPermissionPromptTemplates, AdminPermissionWorkbenchTools,
	AdminPermissionUsers, AdminPermissionCustomerService, AdminPermissionFeedbacks, AdminPermissionAgentLessons,
	AdminPermissionUserGroups, AdminPermissionEcommerceConfig, AdminPermissionEcommerceKnowledge,
	AdminPermissionProducts, AdminPermissionRedeemCodes,
	AdminPermissionPaymentProviders, AdminPermissionPaymentOrders, AdminPermissionPaymentReconciliation, AdminPermissionCredits, AdminPermissionReferrals,
	AdminPermissionInspirations, AdminPermissionAnnouncements, AdminPermissionBannerAnnouncements,
	AdminPermissionAppearance, AdminPermissionFeatures, AdminPermissionDrawingEngine, AdminPermissionSystemPerformance,
	AdminPermissionAccess, AdminPermissionEmail, AdminPermissionSMS, AdminPermissionArkPrivateAssets, AdminPermissionResponseInterception,
	AdminPermissionThirdParty, AdminPermissionSystemUpdate,
	AdminPermissionStorageResources, AdminPermissionRuntimePolicy, AdminPermissionStorageService,
}

func IsAdminPermission(value AdminPermission) bool {
	for _, permission := range AllAdminPermissions {
		if value == permission {
			return true
		}
	}
	return false
}

func (u *User) HasAdminPermission(permission AdminPermission) bool {
	if u == nil || u.Role != UserRoleAdmin {
		return false
	}
	if u.AdminLevel == AdminLevelFull {
		return true
	}
	for _, granted := range u.AdminPermissions {
		if granted == permission {
			return true
		}
	}
	return false
}
