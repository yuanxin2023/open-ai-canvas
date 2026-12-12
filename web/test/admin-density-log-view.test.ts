import { expect, test } from "bun:test";
import { adminDensityStorageKey, normalizeAdminDensity } from "../src/pages/admin/components/admin-density";
import { logBillingLabel, logStatus, logViewStorageKey, normalizeLogView, readLogViewPreference, writeLogViewPreference, type LogView } from "../src/pages/admin/logs/log-view";

test("后台默认紧凑，密度偏好按账号隔离且拒绝无效值", () => {
    expect(normalizeAdminDensity(null)).toBe("compact");
    expect(normalizeAdminDensity("invalid")).toBe("compact");
    expect(normalizeAdminDensity("comfortable")).toBe("comfortable");
    expect(adminDensityStorageKey("ops:a")).not.toBe(adminDensityStorageKey("ops:b"));
    expect(adminDensityStorageKey("ops:a")).toContain("ops%3Aa");
});

test("请求视图默认概览，显式专业视图仍可读取", () => {
    expect(normalizeLogView(null)).toBe("overview");
    expect(normalizeLogView("unknown")).toBe("overview");
    expect(normalizeLogView("overview")).toBe("overview");
    expect(normalizeLogView("troubleshoot")).toBe("troubleshoot");
    expect(normalizeLogView("billing")).toBe("billing");
    expect(normalizeLogView("all")).toBe("all");
});

test("请求视图偏好按账号保存，URL 指定的视图优先", () => {
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) };
    expect(readLogViewPreference("ops:a", storage)).toBe("overview");
    expect(logViewStorageKey("ops:a")).toContain("ops%3Aa");
    for (const view of ["overview", "troubleshoot", "billing", "all"] satisfies LogView[]) {
        writeLogViewPreference("ops:a", view, storage);
        expect(readLogViewPreference("ops:a", storage)).toBe(view);
    }
    expect(readLogViewPreference("ops:b", storage)).toBe("overview");
    expect(normalizeLogView(new URLSearchParams("view=billing").get("view") ?? readLogViewPreference("ops:a", storage))).toBe("billing");
    expect(normalizeLogView(new URLSearchParams().get("view") ?? readLogViewPreference("ops:a", storage))).toBe("all");
    writeLogViewPreference(undefined, "billing", storage);
    expect(values.size).toBe(1);
    expect(readLogViewPreference(undefined, storage)).toBe("overview");
});

test("无效或不可用的视图存储安全回退，不妨碍当前视图切换", () => {
    const invalid = { getItem: () => "invalid", setItem: () => {} };
    const blocked = {
        getItem: () => {
            throw new Error("blocked");
        },
        setItem: () => {
            throw new Error("blocked");
        },
    };
    expect(readLogViewPreference("ops", invalid)).toBe("overview");
    expect(readLogViewPreference("ops", blocked)).toBe("overview");
    expect(() => writeLogViewPreference("ops", "all", blocked)).not.toThrow();
});

test("供应商进行中与失败状态优先于 HTTP 成功，失败不会变绿", () => {
    expect(logStatus({ status: "succeeded", providerStatus: "RUNNING" }).tone).toBe("warning");
    for (const providerStatus of ["failed", "cancelled", "canceled", "expired"]) {
        expect(logStatus({ status: "succeeded", providerStatus }).tone).toBe("error");
    }
    expect(logStatus({ status: "failed", providerStatus: "running" }).tone).toBe("error");
    expect(logStatus({ status: "succeeded" }).tone).toBe("success");
});

test("账务视图区分不计费、未扣积分、预授权与真实结算", () => {
    expect(logBillingLabel({ billable: false, billingAvailable: false })).toBe("不计费");
    expect(logBillingLabel({ billable: true, billingAvailable: false, billingStatus: "settled" })).toBe("未扣积分");
    expect(logBillingLabel({ billable: true, billingAvailable: true })).toBe("已预授权");
    expect(logBillingLabel({ billable: true, billingAvailable: true, billingStatus: "refunded" })).toBe("已退回");
    expect(logBillingLabel({ billable: true, billingAvailable: true, billingStatus: "uncertain" })).toBe("待核对");
});
