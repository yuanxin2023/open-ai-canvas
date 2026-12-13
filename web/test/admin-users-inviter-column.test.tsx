import { expect, test } from "bun:test";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { AdminUser } from "../src/services/api/auth";
import { createUserColumns } from "../src/pages/admin/users/users-columns";
import { loadUserColumns } from "../src/pages/admin/users/users-column-preferences";

function columns(visibleColumns = loadUserColumns()) {
    return createUserColumns({ visibleColumns, onView: () => {}, onEdit: () => {}, onSaveRemark: async () => {}, onPurge: async () => {} });
}

test("inviter column follows email and renders username or no inviter", () => {
    const visible = columns();
    const index = visible.findIndex((column) => column.key === "inviter");
    expect(index).toBe(visible.findIndex((column) => column.key === "email") + 1);
    const render = visible[index].render!;
    const withInviter = { inviter: { id: "sender", username: "alice" } } as AdminUser;
    const inviterMarkup = renderToStaticMarkup(<>{render(undefined, withInviter, 0) as ReactNode}</>);
    expect(inviterMarkup).toContain(">alice</span>");
    expect(inviterMarkup).toContain('title="alice"');
    expect(renderToStaticMarkup(<>{render(undefined, { inviter: null } as AdminUser, 0) as ReactNode}</>)).toContain("无");
});

test("inviter column can be hidden", () => {
    const visible = loadUserColumns();
    visible.delete("inviter");
    expect(columns(visible).some((column) => column.key === "inviter")).toBe(false);
});
