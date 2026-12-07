import { App, Button, Checkbox, Skeleton } from "antd";
import { Link } from "react-router";
import { RefreshCw, RotateCcw, Save, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";

import { getVerificationPolicy, saveVerificationPolicy, type VerificationPolicy } from "@/services/api/verification";
import { Switch } from "@/pages/admin/ui/controls";
import { SettingsSectionCard } from "./admin-ui";

const fields: { key: keyof VerificationPolicy; label: string }[] = [
    { key: "emailRegistration", label: "邮箱验证码注册" },
    { key: "smsRegistration", label: "短信验证码注册" },
    { key: "smsAndEmailRegistration", label: "短信加邮箱双重验证注册" },
    { key: "emailLogin", label: "邮箱验证码登录" },
    { key: "smsLogin", label: "短信验证码登录" },
];

export function AuthVerificationSettings({ refreshKey, disabled, onDirtyChange, onBusyChange }: { refreshKey: number; disabled: boolean; onDirtyChange: (dirty: boolean) => void; onBusyChange: (busy: boolean) => void }) {
    const { message } = App.useApp();
    const [stored, setStored] = useState<VerificationPolicy | null>(null);
    const [draft, setDraft] = useState<VerificationPolicy | null>(null);
    const [error, setError] = useState("");
    const [retry, setRetry] = useState(0);
    const [saving, setSaving] = useState(false);
    const dirty = Boolean(stored && draft && fields.some(({ key }) => stored[key] !== draft[key]));

    useEffect(() => {
        onDirtyChange(dirty);
    }, [dirty, onDirtyChange]);
    useEffect(() => {
        onBusyChange(saving);
    }, [saving, onBusyChange]);
    useEffect(() => {
        let active = true;
        setError("");
        setStored(null);
        setDraft(null);
        void getVerificationPolicy()
            .then((value) => {
                if (active) {
                    setStored(value);
                    setDraft(value);
                }
            })
            .catch((cause) => {
                if (active) setError(cause instanceof Error ? cause.message : "读取验证方式失败");
            });
        return () => {
            active = false;
        };
    }, [refreshKey, retry]);

    const change = (key: keyof VerificationPolicy, enabled: boolean) => {
        if (!draft || saving || disabled) return;
        const next = { ...draft, [key]: enabled };
        if (enabled && key === "smsAndEmailRegistration") next.smsRegistration = next.emailRegistration = false;
        if (enabled && (key === "smsRegistration" || key === "emailRegistration")) next.smsAndEmailRegistration = false;
        setDraft(next);
    };

    const save = async () => {
        if (!draft || saving || disabled) return;
        setSaving(true);
        setError("");
        try {
            const result = await saveVerificationPolicy(draft);
            setStored(result);
            setDraft(result);
            message.success("验证方式已保存");
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "保存验证方式失败");
        } finally {
            setSaving(false);
        }
    };

    return (
        <SettingsSectionCard
            icon={<ShieldCheck className="size-4" />}
            className="admin-access-verification"
            title="验证码验证"
            description="账号密码登录继续可用；以下配置保存后生效。"
            footer={
                <>
                    <span className="admin-access-footer-note">{dirty ? "有修改待保存" : "无未保存修改"}</span>
                    <div className="flex flex-wrap justify-end gap-2">
                        <Button icon={<RotateCcw className="size-4" />} disabled={!dirty || saving || disabled} onClick={() => setDraft(stored)}>
                            撤销
                        </Button>
                        <Button type="primary" icon={<Save className="size-4" />} loading={saving} disabled={!draft || !dirty || disabled} onClick={() => void save()}>
                            保存验证方式
                        </Button>
                    </div>
                </>
            }
        >
            {error ? (
                <div role="alert" className="mb-4 text-sm">
                    {error}
                    {!draft ? (
                        <Button type="link" icon={<RefreshCw className="size-4" />} onClick={() => setRetry((value) => value + 1)}>
                            重试
                        </Button>
                    ) : null}
                </div>
            ) : null}
            {draft ? (
                <div>
                    <div className="admin-access-verification-links">
                        <Link to="/admin/settings/email">配置邮件服务 →</Link>
                        <Link to="/admin/plugins">配置短信插件 →</Link>
                    </div>
                    <div className="admin-access-registration-policy">
                        <div className="admin-access-policy-copy">
                            <strong>注册验证方式</strong>
                            <p>邮箱与短信可同时提供；双重验证要求两项都通过，与单通道互斥。启用前请配置对应服务。</p>
                        </div>
                    </div>
                    <div className="admin-access-registration-methods">
                        {fields.slice(0, 3).map(({ key, label }) => (
                            <Checkbox key={key} checked={draft[key]} disabled={saving || disabled} onChange={(event) => change(key, event.target.checked)}>
                                {label}
                            </Checkbox>
                        ))}
                    </div>
                    {!draft.emailRegistration && !draft.smsRegistration && !draft.smsAndEmailRegistration ? (
                        <p className="admin-access-verification-warning" role="status">
                            未提供注册验证方式，新用户将无法完成注册。
                        </p>
                    ) : null}
                    {fields.slice(3).map(({ key, label }) => (
                        <div key={key} className="admin-access-registration-policy">
                            <div className="admin-access-policy-copy">
                                <strong>{label}</strong>
                                <p>{key === "emailLogin" ? "启用前需配置并开启邮件服务。" : "启用前需配置登录场景的短信渠道。"}</p>
                            </div>
                            <Switch aria-label={label} checked={draft[key]} disabled={saving || disabled} onChange={(checked) => change(key, checked)} />
                        </div>
                    ))}
                </div>
            ) : !error ? (
                <Skeleton active paragraph={{ rows: 4 }} />
            ) : null}
        </SettingsSectionCard>
    );
}
