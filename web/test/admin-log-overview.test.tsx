import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { getLogColumns } from "../src/pages/admin/logs/log-columns";
import { LogToolbar } from "../src/pages/admin/logs/log-toolbar";
import type { ApiCallLog } from "../src/services/api/auth";

const columns = getLogColumns(
    () => {},
    () => {},
);
function render(key: string, patch: Partial<ApiCallLog> = {}) {
    const log = { id: "request-1", status: "succeeded", requestKind: "create", capability: "image", model: "gpt-image-2", mediaCount: 1, billable: true, billingAvailable: true, ...patch } as ApiCallLog;
    return renderToStaticMarkup(columns.find((column) => column.key === key)!.render!(undefined, log, 0) as ReactNode);
}

describe("请求明细完整列表", () => {
    test("工具栏保留搜索筛选及已选条件，移除视图切换", () => {
        const html = renderToStaticMarkup(
            <LogToolbar keyword="image" onSearch={() => {}} activeFilters={[{ key: "status", label: "失败", onRemove: () => {} }]} onReset={() => {}}>
                <span>请求日期</span>
            </LogToolbar>,
        );
        expect(html).toContain('aria-label="搜索请求明细"');
        expect(html).toContain('value="image"');
        expect(html).toContain("筛选");
        expect(html).toContain("失败");
        expect(html).toContain("请求日期");
        expect(html).not.toContain('role="radiogroup"');
        expect(html).not.toContain("request-log-view");
    });

    test("全部字段合并作品尺寸及预扣实收，保留零金额和未结算占位", () => {
        const allColumns = getLogColumns(
            () => {},
            () => {},
        );
        expect(allColumns.map(({ key }) => key)).toEqual(["time", "user", "request", "preview", "channel", "execution", "duration", "result", "charge", "cost", "usage"]);
        const renderAll = (key: string, patch: Partial<ApiCallLog>) =>
            renderToStaticMarkup(allColumns.find((column) => column.key === key)!.render!(undefined, { billable: true, billingAvailable: true, billingReservedMicrocredits: 2_000_000, ...patch } as ApiCallLog, 0) as ReactNode);
        expect(renderAll("preview", { mediaWidth: 1024, mediaHeight: 768 })).toContain("1024×768");
        const zero = renderAll("charge", { billingSettledMicrocredits: 0 });
        expect(zero).toContain("2 / 0");
        const pending = renderAll("charge", {});
        expect(pending).toContain("2 / ");
        expect(pending).toContain("—");
        expect(renderAll("charge", { billable: false, billingSettledMicrocredits: 9_000_000 })).not.toContain("9");
    });

    test("优先用户、模型和结果，提供键盘详情入口而不重复操作列", () => {
        expect(columns.map(({ key }) => key)).toEqual(["time", "user", "request", "preview", "channel", "execution", "duration", "result", "charge", "cost", "usage"]);
        expect(render("user", { userDisplayName: "小王", userAccount: "king" })).toContain("<strong");
        expect(render("user", { userDisplayName: "小王", userAccount: "king" })).toContain("@king");
        expect(render("user", { userDisplayName: "king", userAccount: "king" })).not.toContain("@king");
        expect(render("request")).toContain('aria-label="查看请求详情 request-1"');
        expect(render("request")).toContain("gpt-image-2");
        expect(render("request")).not.toContain("模型生成");
        expect(render("request", { requestKind: "poll" })).toContain("状态查询");
    });

    test("用户备注显示在用户名信息下方，空备注不占行", () => {
        const html = render("user", { userDisplayName: "小王", userAccount: "king", userRemark: "项目联系人" });
        expect(html).toContain('>@king</span><span class="admin-record-secondary" title="项目联系人">项目联系人</span>');
        const accountOnly = render("user", { userAccount: "king", userRemark: "项目联系人" });
        expect(accountOnly).toContain('>king</strong><span class="admin-record-secondary" title="项目联系人">项目联系人</span>');
        expect(render("user", { userAccount: "king", userRemark: " " })).not.toContain("admin-record-secondary");
    });

    test("成功不重复交付文案，处理中不提前宣称产出，保存异常仍明确", () => {
        expect(render("result", { mediaStage: "completed" })).toContain("生成 1 张图片");
        const processing = render("result", { providerStatus: "processing" });
        expect(processing).toContain("处理中");
        expect(processing).not.toContain("生成 1 张图片");
        expect(render("result", { status: "failed", error: "额度不足" })).toContain("额度不足");
        expect(render("result", { taskStatus: "failed", mediaStage: "local_save" })).toContain("保存文件失败");
        expect(render("result", { capability: "video", taskId: "task-1", taskStatus: "failed" })).toContain("可恢复");
    });

    test("账务状态保留未结算、退回和不计费提示", () => {
        const settled = render("charge", { billingSettledMicrocredits: 0, billingStatus: "settled" });
        expect(settled).toContain("已结算");
        expect(settled.indexOf("tabular-nums")).toBeLessThan(settled.indexOf("已结算"));
        expect(render("charge", { billingStatus: "reserved" })).toContain("已预授权");
        expect(render("charge", { billingStatus: "refunded" })).toContain("已退回");
        expect(render("charge", { billingStatus: "uncertain" })).toContain("待核对");
        expect(render("charge", { billingAvailable: false })).toContain("未扣积分");
        expect(render("charge", { billable: false })).toContain("不计费");
    });
});
