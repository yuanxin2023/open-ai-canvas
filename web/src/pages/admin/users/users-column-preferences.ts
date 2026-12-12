export type UserColumnKey = "user" | "remark" | "email" | "inviter" | "credits" | "group" | "recharged" | "consumed" | "lastLoginAt" | "status" | "createdAt" | "actions";

export const userColumnOptions: Array<{ key: UserColumnKey; label: string; locked?: boolean }> = [
    { key: "user", label: "用户", locked: true },
    { key: "remark", label: "备注", locked: true },
    { key: "email", label: "邮箱" },
    { key: "inviter", label: "邀请人" },
    { key: "credits", label: "当前积分" },
    { key: "group", label: "分组" },
    { key: "recharged", label: "累计充值" },
    { key: "consumed", label: "累计消耗" },
    { key: "lastLoginAt", label: "最近登录" },
    { key: "status", label: "状态" },
    { key: "createdAt", label: "注册时间" },
    { key: "actions", label: "操作", locked: true },
];

export const userColumnStorageKey = "admin-users-visible-columns-v3";
const allColumnKeys = userColumnOptions.map((item) => item.key);
const defaultColumnKeys = allColumnKeys.filter((key) => !["recharged", "consumed", "lastLoginAt"].includes(key));

export function loadUserColumns(storage?: Pick<Storage, "getItem">): Set<UserColumnKey> {
    try {
        const current = storage?.getItem(userColumnStorageKey);
        const saved: unknown = JSON.parse(current ?? storage?.getItem("admin-users-visible-columns-v2") ?? "[]");
        const valid = Array.isArray(saved) ? allColumnKeys.filter((key) => saved.includes(key)) : [];
        if (valid.length) {
            // 仅升级旧偏好时加入新列；新版偏好保留用户主动隐藏的选择。
            return new Set([...valid, "user", "remark", "actions", ...(current == null ? ["inviter" as const] : [])]);
        }
    } catch {
        // 浏览器存储不可用或偏好损坏时使用默认列。
    }
    return new Set(defaultColumnKeys);
}
