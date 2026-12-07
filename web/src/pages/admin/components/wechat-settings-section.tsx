import { App, Button, Form, Input } from "antd";
import { MessageCircle, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { Switch } from "@/pages/admin/ui/controls";
import { updateAdminWechatSetting, type WechatSetting, type WechatSettingDraft } from "@/services/api/wechat";
import { useAuthSettingsStore } from "@/stores/use-auth-settings-store";
import { AdminStatusBadge, configuredSecretText, SettingsSectionCard } from "./admin-ui";
import { AccessSettingsDrawer } from "./access-settings-drawer";

type Props = {
    setting: WechatSetting;
    refreshing: boolean;
    onSaved: (setting: WechatSetting) => void;
    onDirtyChange: (dirty: boolean) => void;
    onSavingChange: (saving: boolean) => void;
};

const draftFrom = (setting: WechatSetting): WechatSettingDraft => ({ enabled: setting.enabled, appId: setting.appId, appSecret: "", redirectUrl: setting.redirectUrl });

export function WechatSettingsSection({ setting, refreshing, onSaved, onDirtyChange, onSavingChange }: Props) {
    const { message } = App.useApp();
    const [form] = Form.useForm<WechatSettingDraft>();
    const [dirty, setDirty] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [open, setOpen] = useState(false);
    useEffect(() => {
        form.setFieldsValue(draftFrom(setting));
        setDirty(false);
        setError("");
        onDirtyChange(false);
    }, [setting, form, onDirtyChange]);
    const markDirty = () => {
        const values = form.getFieldsValue(true);
        const changed = values.enabled !== setting.enabled || values.appId.trim() !== setting.appId || values.redirectUrl.trim() !== setting.redirectUrl || Boolean(values.appSecret.trim());
        setDirty(changed);
        onDirtyChange(changed);
        setError("");
    };
    const reset = () => {
        form.setFieldsValue(draftFrom(setting));
        form.setFields([]);
        setDirty(false);
        onDirtyChange(false);
        setError("");
    };
    const save = async () => {
        if (saving || refreshing) return;
        const values = form.getFieldsValue(true);
        const draft = { ...values, appId: values.appId.trim(), appSecret: values.appSecret.trim(), redirectUrl: values.redirectUrl.trim() };
        if (draft.enabled && (!draft.appId || (!draft.appSecret && !setting.hasAppSecret) || !draft.redirectUrl)) {
            setError("启用前请填写网站应用的 AppID、AppSecret 和 HTTPS 回调地址。");
            return;
        }
        setSaving(true);
        onSavingChange(true);
        setError("");
        try {
            const { setting: saved } = await updateAdminWechatSetting(draft);
            if (saved.enabled !== draft.enabled || saved.appId !== draft.appId || saved.redirectUrl !== draft.redirectUrl || (saved.enabled && !saved.hasAppSecret)) throw new Error("服务端返回的微信配置与本次保存不一致");
            onSaved(saved);
            await useAuthSettingsStore.getState().load({ maxAgeMs: 0 });
            message.success("微信登录配置已保存");
        } catch (cause) {
            setError(`${cause instanceof Error ? cause.message : "保存失败"}。请重新读取当前配置后再决定是否保存。`);
        } finally {
            setSaving(false);
            onSavingChange(false);
        }
    };
    return (
        <>
            <div className="admin-access-channel-row">
                <span className="admin-access-channel-icon">
                    <MessageCircle className="size-5" aria-hidden="true" />
                </span>
                <div className="admin-access-channel-copy">
                    <h3>微信开放平台</h3>
                    <p>网站应用扫码登录 · {setting.hasAppSecret ? "应用密钥已配置" : "接入信息待填写"}</p>
                </div>
                <AdminStatusBadge label={dirty ? "待保存" : setting.enabled ? "已启用" : "未启用"} tone={dirty ? "warning" : setting.enabled ? "success" : "neutral"} />
                <Button disabled={refreshing} onClick={() => setOpen(true)}>
                    配置<span className="sr-only">微信</span>
                </Button>
            </div>
            <AccessSettingsDrawer
                title="微信登录"
                open={open}
                dirty={dirty}
                busy={saving || refreshing}
                onClose={() => setOpen(false)}
                onDiscard={reset}
                footer={
                    <>
                        <span className="admin-access-footer-note">{dirty ? "有修改待保存" : "保存后生效"}</span>
                        <div className="flex flex-wrap items-center gap-2">
                            <Button disabled={!dirty || saving || refreshing} onClick={reset}>
                                撤销
                            </Button>
                            <Button type="primary" icon={<Save className="size-4" />} disabled={!dirty || refreshing} loading={saving} onClick={() => void save()}>
                                保存配置
                            </Button>
                        </div>
                    </>
                }
            >
                <div id="admin-access-wechat" className="admin-settings-anchor">
                    <SettingsSectionCard
                        className="admin-access-section admin-access-wechat-section"
                        icon={<MessageCircle className="size-4" aria-hidden="true" />}
                        title="微信登录"
                        description="使用微信开放平台的网站应用，支持扫码与桌面微信快速确认。"
                        status={<AdminStatusBadge label={dirty ? "待保存" : setting.enabled ? "已启用" : "未启用"} tone={dirty ? "warning" : setting.enabled ? "success" : "neutral"} />}
                    >
                        {error ? (
                            <div className="admin-access-inline-alert" role="alert">
                                {error}
                            </div>
                        ) : null}
                        <Form form={form} layout="vertical" requiredMark={false} initialValues={draftFrom(setting)} disabled={saving || refreshing} onValuesChange={markDirty}>
                            <div className="admin-access-provider-toggle">
                                <span className="admin-access-policy-icon">
                                    <MessageCircle className="size-5" aria-hidden="true" />
                                </span>
                                <div className="admin-access-policy-copy">
                                    <strong>在登录与注册页显示微信</strong>
                                    <p>已有账号可在个人设置中绑定微信，继续使用原有项目与余额。</p>
                                </div>
                                <Form.Item noStyle name="enabled" valuePropName="checked">
                                    <Switch aria-label="在登录与注册页显示微信" />
                                </Form.Item>
                            </div>
                            <div className="admin-access-form-section">
                                <div className="admin-access-form-grid is-credentials">
                                    <Form.Item name="appId" label="AppID（网站应用）" extra="更换 AppID 会改变身份范围，已有绑定需要规划迁移。">
                                        <Input autoComplete="off" placeholder="微信开放平台的网站应用 AppID" />
                                    </Form.Item>
                                    <Form.Item name="appSecret" label={`AppSecret${setting.hasAppSecret ? `（${configuredSecretText}）` : ""}`}>
                                        <Input.Password autoComplete="new-password" placeholder={setting.hasAppSecret ? "留空保留原密钥" : "仅在服务端加密保存"} />
                                    </Form.Item>
                                    <Form.Item name="redirectUrl" label="本站回调地址" className="admin-access-form-span-full" extra="必须使用 HTTPS；回调域名须与微信开放平台审核配置一致。">
                                        <Input inputMode="url" placeholder="https://你的域名/api/auth/wechat/callback" />
                                    </Form.Item>
                                </div>
                                <p className="admin-access-footer-note">需先通过网站应用与微信登录权限审核。微信内公众号网页授权需另行接入。</p>
                            </div>
                        </Form>
                    </SettingsSectionCard>
                </div>
            </AccessSettingsDrawer>
        </>
    );
}
