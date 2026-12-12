import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { getLogColumns } from "../src/pages/admin/logs/log-columns";
import type { ApiCallLog } from "../src/services/api/auth";

const columns = getLogColumns(
    "overview",
    () => {},
    () => {},
);
function render(key: string, patch: Partial<ApiCallLog> = {}) {
    const log = { id: "request-1", status: "succeeded", requestKind: "create", capability: "image", model: "gpt-image-2", mediaCount: 1, billable: true, billingAvailable: true, ...patch } as ApiCallLog;
    return renderToStaticMarkup(columns.find((column) => column.key === key)!.render!(undefined, log, 0) as ReactNode);
}

describe("请求明细概览", () => {
    test("优先用户、模型和结果，提供键盘详情入口而不重复操作列", () => {
        expect(columns.map(({ key }) => key)).toEqual(["time", "user", "request", "channel", "result", "preview", "duration", "charge"]);
        expect(render("user", { userDisplayName: "小王", userAccount: "king" })).toContain("<strong");
        expect(render("user", { userDisplayName: "小王", userAccount: "king" })).toContain("@king");
        expect(render("user", { userDisplayName: "king", userAccount: "king" })).not.toContain("@king");
        expect(render("request")).toContain('aria-label="查看请求详情 request-1"');
        expect(render("request")).toContain("gpt-image-2");
        expect(render("request")).not.toContain("模型生成");
        expect(render("request", { requestKind: "poll" })).toContain("状态查询");
    });

    test("成功不重复交付文案，处理中不提前宣称产出，保存异常仍明确", () => {
        expect(render("result", { mediaStage: "completed" })).toContain("生成 1 张图片");
        expect(render("result", { mediaStage: "completed" })).not.toContain("素材登记成功");
        const processing = render("result", { providerStatus: "processing" });
        expect(processing).toContain("等待上游返回");
        expect(processing).not.toContain("生成 1 张图片");
        expect(render("result", { status: "failed", error: "额度不足" })).toContain("额度不足");
        expect(render("result", { taskStatus: "failed", mediaStage: "local_save" })).toContain("保存文件失败");
        expect(render("result", { capability: "video", taskId: "task-1", taskStatus: "failed" })).toContain("可恢复");
    });

    test("实收不使用预授权代替，零、未结算与退回分别显示", () => {
        const pending = render("charge", { billingReservedMicrocredits: 2_000_000, billingStatus: "reserved" });
        expect(pending).toContain("—");
        expect(pending).toContain("未结算");
        expect(pending).not.toContain(">2<");
        expect(render("charge", { billingSettledMicrocredits: 0, billingStatus: "settled" })).toContain("<strong>0</strong>");
        expect(render("charge", { billingSettledMicrocredits: 2_000_000, billingStatus: "settled" })).toContain("<strong>2</strong>");
        expect(render("charge", { billingStatus: "refunded" })).toContain("已退回");
        expect(render("charge", { billable: false })).toContain("不计费");
    });
});
