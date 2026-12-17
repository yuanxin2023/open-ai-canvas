import { useQuery } from "@tanstack/react-query";
import { App, Button, Input, Skeleton } from "antd";
import { KeyRound, Mail, Shield, Smartphone, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router";

import { VerificationFields } from "@/components/auth/verification-fields";
import { Callout } from "@/components/ui/product/callout";
import { applyUserSession } from "@/lib/user-session";
import { invalidateAuthSessionCache } from "@/services/api/auth";
import { changeProfileEmail, changeProfilePassword, profileLinuxDOReauthURL, requestProfileEmailCode } from "@/services/api/profile";
import { ApiError } from "@/services/api/request";
import { bindVerification, emptyVerification } from "@/services/api/verification";
import { loadProfileSession } from "@/services/profile-session";
import { useUserStore } from "@/stores/use-user-store";
import { profilePasswordError, profileReauthReady, profileSecondsRemaining } from "./profile-validation";
import { profileWechatURL } from "@/services/api/wechat";

export function AccountSecurityPanel({ onBusyChange }: { onBusyChange: (busy: boolean) => void }) {
    const { message } = App.useApp();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const bindResult = searchParams.get("bind");
    const reauthResult = searchParams.get("reauth");
    const userId = useUserStore((state) => state.user?.id);
    const profileQuery = useQuery({ queryKey: ["user-profile", userId], queryFn: ({ signal }) => loadProfileSession(userId, signal), enabled: !!userId, retry: false, refetchOnWindowFocus: false, staleTime: 0 });
    const profile = profileQuery.data?.user.id === userId ? profileQuery.data : undefined;
    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [email, setEmail] = useState("");
    const [emailCode, setEmailCode] = useState("");
    const [emailTicket, setEmailTicket] = useState<{ value: string; expiresAt: number } | null>(null);
    const [phone, setPhone] = useState({ ...emptyVerification });
    const [retryAt, setRetryAt] = useState(0);
    const [now, setNow] = useState(Date.now());
    const [pending, setPending] = useState("");
    const pendingRef = useRef(false);
    const [error, setError] = useState("");
    const busy = Boolean(pending);
    const reauthReady = profileReauthReady(profile?.reauthenticatedUntil, now);
    const identityReady = Boolean(profile && (profile.hasPassword ? currentPassword : reauthReady));
    const sameUser = () => useUserStore.getState().user?.id === userId;
    const retrySeconds = profileSecondsRemaining(retryAt, now);
    const ticketReady = Boolean(emailTicket && profileSecondsRemaining(emailTicket.expiresAt, now));

    useEffect(() => {
        if (!bindResult && !reauthResult) return;
        if (bindResult) message[bindResult === "success" ? "success" : "error"](bindResult === "success" ? "微信已绑定" : "微信绑定失败，请重试");
        if (reauthResult === "error") setError("身份验证失败，请重试");
        const next = new URLSearchParams(searchParams);
        next.delete("bind");
        next.delete("reauth");
        setSearchParams(next, { replace: true });
    }, [bindResult, reauthResult, message, searchParams, setSearchParams]);

    useEffect(() => {
        onBusyChange(busy);
    }, [busy, onBusyChange]);
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, []);

    const begin = (action: string) => {
        if (pendingRef.current || !profile || !sameUser()) return false;
        pendingRef.current = true;
        setPending(action);
        setError("");
        return true;
    };
    const end = () => {
        pendingRef.current = false;
        setPending("");
    };
    const fail = (cause: unknown) => setError(cause instanceof Error ? cause.message : "安全操作失败，请稍后重试");

    const savePassword = async (event: FormEvent) => {
        event.preventDefault();
        const validation = profilePasswordError(newPassword);
        if (validation || newPassword !== confirmPassword) {
            setError(validation || "两次输入的密码不一致");
            return;
        }
        if (!identityReady || !begin("password")) return;
        try {
            await changeProfilePassword({ currentPassword, newPassword });
            if (!sameUser()) return;
            setCurrentPassword("");
            setNewPassword("");
            setConfirmPassword("");
            setEmailTicket(null);
            setPhone({ ...emptyVerification });
            invalidateAuthSessionCache();
            message.success("密码已更新，保留当前登录，其他设备需要重新登录");
            await profileQuery.refetch();
        } catch (cause) {
            fail(cause);
        } finally {
            end();
        }
    };

    const sendEmailCode = async () => {
        if (!profile?.emailEnabled || !identityReady || retrySeconds || !begin("email-code")) return;
        setEmailTicket(null);
        setEmailCode("");
        setRetryAt(Date.now() + 60_000);
        try {
            const result = await requestProfileEmailCode({ email: email.trim(), currentPassword });
            if (!sameUser()) return;
            const received = Date.now();
            setEmailTicket({ value: result.ticket, expiresAt: received + result.expiresIn * 1000 });
            setRetryAt(received + result.retryAfter * 1000);
            setNow(received);
            message.success("验证码已发送到新邮箱");
        } catch (cause) {
            if (cause instanceof ApiError && cause.retryAfterMs) setRetryAt(Date.now() + cause.retryAfterMs);
            fail(cause);
        } finally {
            end();
        }
    };

    const saveEmail = async (event: FormEvent) => {
        event.preventDefault();
        if (!identityReady || !ticketReady || !emailTicket || !begin("email")) return;
        try {
            const result = await changeProfileEmail({ ticket: emailTicket.value, emailCode, currentPassword });
            if (!sameUser()) return;
            invalidateAuthSessionCache();
            let cleanupFailed = false;
            try {
                await applyUserSession({ user: null });
            } catch {
                cleanupFailed = true;
                useUserStore.getState().clearSession();
                useUserStore.getState().setHydrated(true);
            }
            const notice = `邮箱已更新，所有设备需要重新登录${result.notificationStatus === "failed" ? "；旧邮箱通知发送失败" : ""}${cleanupFailed ? "；本地缓存清理失败" : ""}`;
            if (result.notificationStatus === "failed" || cleanupFailed) message.warning(notice);
            else message.success(notice);
            navigate("/login", { replace: true });
        } catch (cause) {
            fail(cause);
        } finally {
            end();
        }
    };

    const savePhone = async (event: FormEvent) => {
        event.preventDefault();
        if (!phone.ticket || !/^\d{6}$/.test(phone.smsCode) || !begin("phone")) return;
        try {
            const result = await bindVerification(phone);
            if (!sameUser()) return;
            if (result.user.id !== userId) throw new Error("绑定结果与当前账号不一致，请刷新后重试");
            useUserStore.getState().setUser(result.user);
            setPhone({ ...emptyVerification });
            message.success("手机已验证并绑定");
            await profileQuery.refetch();
        } catch (cause) {
            fail(cause);
        } finally {
            end();
        }
    };

    if (profileQuery.isPending) return <Skeleton active paragraph={{ rows: 6 }} />;
    if (profileQuery.isError || !profile)
        return (
            <Callout tone="error" title="安全资料加载失败" action={<Button onClick={() => void profileQuery.refetch()}>重试</Button>}>
                {profileQuery.error instanceof Error ? profileQuery.error.message : "请稍后重试"}
            </Callout>
        );

    const canBindPhone = profile.smsBindingAvailable && profile.hasPassword;
    return (
        <div className="settings-security">
            {profile.hasPassword ? (
                <section className="settings-security-card settings-security-identity" aria-labelledby="security-identity-title">
                    <SecurityHeading id="security-identity-title" icon={Shield} title="验证当前身份">
                        <p id="security-identity-help">修改密码或更换邮箱前，请输入当前密码。</p>
                    </SecurityHeading>
                    <Input.Password
                        id="security-current-password"
                        aria-label="当前密码"
                        aria-describedby="security-identity-help"
                        placeholder="当前密码"
                        size="large"
                        value={currentPassword}
                        autoComplete="current-password"
                        disabled={busy}
                        onChange={(event) => {
                            setCurrentPassword(event.target.value);
                            setEmailTicket(null);
                            setEmailCode("");
                            setPhone({ ...emptyVerification });
                        }}
                    />
                </section>
            ) : (
                <Callout
                    className="settings-security-callout"
                    tone={reauthReady ? "success" : "info"}
                    icon={reauthReady ? undefined : Shield}
                    title="验证当前身份"
                    action={
                        profile.wechatEnabled && profile.wechatBound ? (
                            <Button disabled={busy} onClick={() => window.location.assign(profileWechatURL("reauth"))}>
                                使用微信验证
                            </Button>
                        ) : profile.linuxdoEnabled && profile.linuxdoBound ? (
                            <Button disabled={busy} onClick={() => window.location.assign(profileLinuxDOReauthURL())}>
                                {reauthReady ? "重新验证" : "使用 Linux.do 验证"}
                            </Button>
                        ) : undefined
                    }
                >
                    {reauthReady
                        ? `身份验证有效期剩余 ${profileSecondsRemaining(Date.parse(profile.reauthenticatedUntil!), now)} 秒`
                        : (profile.wechatEnabled && profile.wechatBound) || (profile.linuxdoEnabled && profile.linuxdoBound)
                          ? "请通过已绑定的第三方账号验证，随后可设置密码或更换邮箱。"
                          : "当前账号未设置密码，且第三方身份验证不可用，请联系管理员。"}
                </Callout>
            )}
            {error ? (
                <Callout tone="error" role="alert">
                    {error}
                </Callout>
            ) : null}
            <div className="settings-security-grid">
                <form className="settings-security-card settings-security-form" aria-labelledby="security-password-title" onSubmit={savePassword}>
                    <SecurityHeading id="security-password-title" icon={KeyRound} title={profile.hasPassword ? "修改登录密码" : "设置登录密码"}>
                        <p>更新后保留当前登录，其他设备需要重新登录。</p>
                    </SecurityHeading>
                    <div className="settings-security-fields">
                        <label className="settings-security-field">
                            <span>新密码</span>
                            <Input.Password size="large" value={newPassword} autoComplete="new-password" disabled={busy} onChange={(event) => setNewPassword(event.target.value)} required />
                        </label>
                        <label className="settings-security-field">
                            <span>确认新密码</span>
                            <Input.Password size="large" value={confirmPassword} autoComplete="new-password" disabled={busy} onChange={(event) => setConfirmPassword(event.target.value)} required />
                        </label>
                    </div>
                    <Button className="settings-security-submit" type="primary" htmlType="submit" loading={pending === "password"} disabled={busy || !identityReady || !newPassword || !confirmPassword}>
                        保存密码
                    </Button>
                </form>
                <form className="settings-security-card settings-security-form" aria-labelledby="security-email-title" onSubmit={saveEmail}>
                    <SecurityHeading id="security-email-title" icon={Mail} title="安全邮箱">
                        <p>当前邮箱 · {profile.user.email || "未绑定"}</p>
                        <p>更换成功后，所有设备需要重新登录。</p>
                    </SecurityHeading>
                    {profile.emailEnabled ? (
                        <div className="settings-security-fields">
                            <label className="settings-security-field">
                                <span>新邮箱</span>
                                <Input
                                    type="email"
                                    size="large"
                                    value={email}
                                    disabled={busy}
                                    onChange={(event) => {
                                        setEmail(event.target.value);
                                        setEmailTicket(null);
                                        setEmailCode("");
                                    }}
                                    autoComplete="email"
                                    required
                                />
                            </label>
                            <div className="settings-security-field">
                                <label htmlFor="security-email-code">邮箱验证码</label>
                                <div className="settings-security-code-row">
                                    <Input
                                        id="security-email-code"
                                        size="large"
                                        value={emailCode}
                                        disabled={busy}
                                        onChange={(event) => setEmailCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                                        autoComplete="one-time-code"
                                        inputMode="numeric"
                                        required
                                    />
                                    <Button size="large" loading={pending === "email-code"} disabled={busy || !identityReady || !email.trim() || retrySeconds > 0} onClick={() => void sendEmailCode()}>
                                        {retrySeconds ? `${retrySeconds} 秒后重发` : "获取验证码"}
                                    </Button>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <p className="settings-security-note">邮件服务暂不可用，请联系管理员。</p>
                    )}
                    {profile.emailEnabled && (
                        <Button className="settings-security-submit" type="primary" htmlType="submit" loading={pending === "email"} disabled={busy || !identityReady || !ticketReady || emailCode.length !== 6}>
                            更换邮箱
                        </Button>
                    )}
                </form>
            </div>
            <section className="settings-security-card settings-security-phone" aria-labelledby="security-phone-title">
                <div className="settings-security-phone-row">
                    <div className="settings-security-phone-label">
                        <Smartphone className="settings-security-icon" aria-hidden="true" />
                        <h3 id="security-phone-title">验证手机</h3>
                        <span className="settings-security-phone-status">{profile.user.phone || "未绑定"}</span>
                    </div>
                    {!canBindPhone && <p className="settings-security-note">{!profile.hasPassword ? "请先设置登录密码，再验证手机。" : "手机绑定暂未启用。"}</p>}
                </div>
                {canBindPhone && (
                    <form className="settings-security-form settings-security-phone-form" aria-labelledby="security-phone-title" onSubmit={savePhone}>
                        <VerificationFields purpose="bind" method="sms" value={phone} onChange={setPhone} password={currentPassword} disabled={busy} />
                        <Button className="settings-security-submit" type="primary" htmlType="submit" loading={pending === "phone"} disabled={busy || !phone.ticket || phone.smsCode.length !== 6}>
                            验证并绑定手机
                        </Button>
                    </form>
                )}
            </section>
            {profile.wechatEnabled || profile.wechatBound ? (
                <Callout
                    className="settings-security-callout"
                    title="微信账号"
                    action={
                        !profile.wechatBound ? (
                            <Button disabled={busy || !profile.wechatEnabled} onClick={() => window.location.assign(profileWechatURL("bind"))}>
                                绑定微信
                            </Button>
                        ) : undefined
                    }
                >
                    {profile.wechatBound ? "已绑定微信，可用于登录和身份验证。" : "绑定微信后可使用微信登录。"}
                </Callout>
            ) : null}
        </div>
    );
}

function SecurityHeading({ id, icon: Icon, title, children }: { id: string; icon: LucideIcon; title: string; children: ReactNode }) {
    return (
        <div className="settings-security-heading">
            <Icon className="settings-security-icon" aria-hidden="true" />
            <div className="min-w-0">
                <h3 id={id}>{title}</h3>
                <div className="settings-security-note">{children}</div>
            </div>
        </div>
    );
}
