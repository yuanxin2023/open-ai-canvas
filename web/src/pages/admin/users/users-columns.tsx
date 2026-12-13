import { App, Input } from "antd";
import type { ColumnsType } from "antd/es/table";
import { Eye, SlidersHorizontal, UserRoundX } from "lucide-react";
import { useState } from "react";

import { formatCredits } from "@/constant/credits";
import { IdentityProviderBadge } from "@/components/layout/identity-provider-badge";
import { AdminRowActions, AdminStatusBadge } from "../components/admin-ui";
import type { AdminUser } from "@/services/api/auth";
import { UserGroupBadge } from "@/components/layout/user-group-badge";
import { userGroupCode, type PublicUserGroup } from "@/services/api/user-groups";
import type { UserColumnKey } from "./users-column-preferences";

export function createUserColumns({
    groups = [],
    actorId,
    visibleColumns,
    onView,
    onEdit,
    onSaveRemark,
    onPurge,
}: {
    groups?: PublicUserGroup[];
    actorId?: string;
    visibleColumns: Set<UserColumnKey>;
    onView: (user: AdminUser) => void;
    onEdit: (user: AdminUser) => void;
    onSaveRemark: (userId: string, remark: string) => Promise<void>;
    onPurge: (user: AdminUser) => Promise<void>;
}): ColumnsType<AdminUser> {
    const columns: Array<ColumnsType<AdminUser>[number] & { key: UserColumnKey }> = [
        {
            key: "user",
            title: "用户",
            dataIndex: "username",
            render: (_, user) => (
                <div className="w-max max-w-[20ch]">
                    <div className="flex min-w-0 items-center gap-1.5">
                        <button type="button" className="admin-table-primary-link min-w-0 truncate font-medium" title={user.username} onClick={() => onView(user)}>
                            {user.username}
                        </button>
                        <IdentityProviderBadge user={user} />
                    </div>
                    <div className="truncate text-xs text-foreground/45" title={`@${user.username}`}>
                        @{user.username}
                    </div>
                </div>
            ),
        },
        {
            key: "remark",
            title: "备注",
            dataIndex: "remark",
            render: (_, user) => (
                <div className="w-max min-w-[5ch] max-w-[24ch]">
                    <UserRemarkCell key={user.id} user={user} onSave={onSaveRemark} />
                </div>
            ),
        },
        {
            key: "email",
            title: "邮箱",
            dataIndex: "email",
            align: "center",
            render: (email) =>
                email ? (
                    <span className="inline-block max-w-[28ch] truncate align-middle" title={email}>
                        {email}
                    </span>
                ) : (
                    <span className="text-foreground/40">未填写</span>
                ),
        },
        {
            key: "inviter",
            title: "邀请人",
            align: "center",
            render: (_, user) =>
                user.inviter ? (
                    <span className="inline-block max-w-[20ch] truncate align-middle" title={user.inviter.username}>
                        {user.inviter.username}
                    </span>
                ) : (
                    <span className="text-foreground/40">无</span>
                ),
        },
        {
            key: "credits",
            title: "当前积分",
            dataIndex: "availableMicrocredits",
            align: "center",
            render: (value, user) => (
                <div className="tabular-nums">
                    <div title={`通用冻结：${formatCredits(user.reservedMicrocredits)}`}>{formatCredits(value)}</div>
                    {(user.imageAvailableMicrocredits || 0) > 0 ? <div className="text-xs text-foreground/60">仅图片 {formatCredits(user.imageAvailableMicrocredits || 0)}</div> : null}
                    {(user.videoAvailableMicrocredits || 0) > 0 ? <div className="text-xs text-foreground/60">仅视频 {formatCredits(user.videoAvailableMicrocredits || 0)}</div> : null}
                    {(user.imageReservedMicrocredits || 0) + (user.videoReservedMicrocredits || 0) > 0 ? (
                        <div className="text-xs text-foreground/45">专享冻结 {formatCredits((user.imageReservedMicrocredits || 0) + (user.videoReservedMicrocredits || 0))}</div>
                    ) : null}
                </div>
            ),
        },
        {
            key: "group",
            title: "分组",
            align: "center",
            render: (_, user) => {
                const code = userGroupCode(user.userGroup);
                const group = groups.find((item) => item.code === code);
                return (
                    <span className="inline-flex items-center gap-1">
                        <span>{group?.name || (code === "default" ? "默认分组" : code)}</span>
                        {group ? <UserGroupBadge group={group} compact /> : null}
                    </span>
                );
            },
        },
        { key: "recharged", title: "累计充值", dataIndex: "rechargedMicrocredits", align: "center", render: (value?: number) => <span className="tabular-nums">{value === undefined ? "—" : formatCredits(value)}</span> },
        { key: "consumed", title: "累计消耗", dataIndex: "consumedMicrocredits", align: "center", render: (value?: number) => <span className="tabular-nums">{value === undefined ? "—" : formatCredits(value)}</span> },
        {
            key: "lastLoginAt",
            title: "最近登录",
            dataIndex: "lastLoginAt",
            align: "center",
            render: (value?: string) => (value ? <span title={formatTime(value)}>{formatTime(value)}</span> : <span className="text-foreground/40">从未登录</span>),
        },
        { key: "status", title: "状态", dataIndex: "status", align: "center", render: (status) => <AdminStatusBadge label={status === "active" ? "已启用" : "已停用"} tone={status === "active" ? "success" : "neutral"} /> },
        {
            key: "createdAt",
            title: "注册时间",
            dataIndex: "createdAt",
            align: "center",
            render: (value) => (
                <span className="tabular-nums" title={formatTime(value)}>
                    {formatCompactTime(value)}
                </span>
            ),
        },
        {
            key: "actions",
            title: "操作",
            align: "center",
            render: (_, user) => (
                <AdminRowActions
                    primary={{ label: "详情", icon: <Eye className="size-3.5" />, onClick: () => onView(user) }}
                    visibleActionCount={2}
                    actions={[
                        { key: "manage", label: "管理", icon: <SlidersHorizontal className="size-3.5" />, onClick: () => onEdit(user) },
                        {
                            key: "purge",
                            label: "注销",
                            icon: <UserRoundX className="size-3.5" />,
                            danger: true,
                            disabled: user.id === actorId,
                            confirm: {
                                title: `确认注销“${user.username}”？`,
                                description: "注销后将永久删除该用户账号，以及该用户产生的画布、项目、素材、任务、积分、支付记录和其他全部资料。此操作不可恢复。",
                                okText: "确认注销并删除",
                            },
                            onClick: () => onPurge(user),
                        },
                    ]}
                />
            ),
        },
    ];
    return columns.filter((column) => column.key === "remark" || visibleColumns.has(column.key));
}

function UserRemarkCell({ user, onSave }: { user: AdminUser; onSave: (userId: string, remark: string) => Promise<void> }) {
    const { message } = App.useApp();
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(user.remark || "");
    const [saving, setSaving] = useState(false);

    const save = async () => {
        if (saving) return;
        const remark = draft.trim();
        if (remark === (user.remark || "")) {
            setEditing(false);
            return;
        }
        setSaving(true);
        try {
            await onSave(user.id, remark);
            setEditing(false);
        } catch (error) {
            message.error(error instanceof Error ? error.message : "保存备注失败");
        } finally {
            setSaving(false);
        }
    };

    if (editing)
        return (
            <Input
                autoFocus
                variant="borderless"
                size="small"
                maxLength={500}
                value={draft}
                readOnly={saving}
                aria-busy={saving}
                aria-label={`编辑 ${user.username} 的备注`}
                placeholder="未备注"
                onClick={(event) => event.stopPropagation()}
                onChange={(event) => setDraft(event.target.value)}
                onBlur={() => void save()}
                onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return;
                    if (event.key === "Enter") {
                        event.preventDefault();
                        event.currentTarget.blur();
                    }
                }}
            />
        );

    return (
        <button
            type="button"
            className="block w-full min-w-0 truncate rounded text-left hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
            aria-label={`编辑 ${user.username} 的备注`}
            title={user.remark || "点击添加备注"}
            onClick={(event) => {
                event.stopPropagation();
                setDraft(user.remark || "");
                setEditing(true);
            }}
        >
            <span className={user.remark ? undefined : "text-foreground/40"}>{user.remark || "未备注"}</span>
        </button>
    );
}

function formatTime(value?: string) {
    return value ? new Date(value).toLocaleString("zh-CN", { hour12: false }) : "--";
}

function formatCompactTime(value?: string) {
    if (!value) return "--";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "--";
    return date.toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
}
