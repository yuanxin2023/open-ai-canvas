import { describe, expect, test } from "bun:test";

import { loadUserColumns, userColumnStorageKey } from "../src/pages/admin/users/users-column-preferences";

function storage(values: Record<string, string>) {
    return { getItem: (key: string) => values[key] ?? null };
}

describe("user list column preferences", () => {
    test("shows inviter by default after email", () => {
        const columns = [...loadUserColumns()];
        expect(columns.indexOf("inviter")).toBe(columns.indexOf("email") + 1);
        expect(columns).not.toContain("recharged");
    });

    test("upgrades old preferences while preserving other selections", () => {
        const columns = loadUserColumns(storage({ "admin-users-visible-columns-v2": JSON.stringify(["user", "recharged", "actions"]) }));
        expect(columns.has("inviter")).toBe(true);
        expect(columns.has("recharged")).toBe(true);
        expect(columns.has("email")).toBe(false);
        expect(columns.has("remark")).toBe(true);
    });

    test("hiding inviter survives saving and reloading", () => {
        const values = { "admin-users-visible-columns-v2": JSON.stringify(["user", "email", "actions"]) };
        const upgraded = loadUserColumns(storage(values));
        upgraded.delete("inviter");
        const reloaded = loadUserColumns(storage({ ...values, [userColumnStorageKey]: JSON.stringify([...upgraded]) }));
        expect(reloaded.has("inviter")).toBe(false);
        expect(reloaded.has("email")).toBe(true);
    });

    test("new preferences take precedence and discard unknown columns", () => {
        const columns = loadUserColumns(storage({ [userColumnStorageKey]: JSON.stringify(["user", "inviter", "unknown"]), "admin-users-visible-columns-v2": JSON.stringify(["email"]) }));
        expect([...columns]).toEqual(["user", "inviter", "remark", "actions"]);
    });

    test("invalid and unavailable storage use defaults", () => {
        for (const value of ["broken", "null", "{}", "[]", '["unknown"]']) {
            expect(loadUserColumns(storage({ [userColumnStorageKey]: value }))).toEqual(loadUserColumns());
        }
        expect(
            loadUserColumns({
                getItem: () => {
                    throw new Error("unavailable");
                },
            }),
        ).toEqual(loadUserColumns());
    });
});
