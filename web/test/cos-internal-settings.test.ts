import { expect, test } from "bun:test";
import { changesRequireOSSRetest } from "../src/lib/oss-settings";
import { connectionInput, formValues, hasStorageChanges, isAdminOSSSetting, normalizeStoragePayload, providerDraftValues, storageResponseMatches, validateStorageDraft } from "../src/pages/admin/settings/storage-settings-model";
import type { AdminOSSSetting } from "../src/services/api/auth";

const setting: AdminOSSSetting = {
    enabled: true,
    provider: "tencent",
    cosInternal: false,
    endpoint: "https://files.example.com",
    bucket: "private-1234567890",
    region: "ap-shanghai",
    pathPrefix: "images",
    accessKeyId: "test",
    hasAccessKeySecret: true,
    hasSessionToken: false,
    s3Preset: "custom",
    pathStyle: false,
    allowPrivateProxy: false,
    allowUserS3: false,
    publicBaseUrl: "",
    cdnBaseUrl: "",
    cdnAuthMode: "",
    requireCDN: false,
};

test("COS 内网开关需要重测，测试和保存保留同一个公网签名域名", () => {
    expect(isAdminOSSSetting(setting)).toBe(true);
    const values = { ...formValues(setting), cosInternal: true };
    expect(hasStorageChanges(values, setting)).toBe(true);
    expect(changesRequireOSSRetest({ cosInternal: true })).toBe(true);
    expect(validateStorageDraft(values, setting)).toBe("");
    const payload = normalizeStoragePayload(values, setting);
    for (const data of [payload, connectionInput(values)]) {
        expect(data).toMatchObject({ cosInternal: true, endpoint: setting.endpoint, bucket: setting.bucket, region: setting.region, accessKeySecret: "" });
    }
    expect(storageResponseMatches(setting, payload)).toBe(false);
    const saved = { ...setting, cosInternal: true };
    expect(storageResponseMatches(saved, payload)).toBe(true);
    expect(hasStorageChanges(formValues(saved), saved)).toBe(false);
    expect(hasStorageChanges({ ...values, cosInternal: false }, saved)).toBe(true);
});

test("COS 内网模式要求地域和 HTTPS，切换厂商不会沿用内网设置", () => {
    const values = { ...formValues(setting), cosInternal: true };
    expect(validateStorageDraft({ ...values, region: "" }, setting)).toContain("Region");
    expect(validateStorageDraft({ ...values, endpoint: "http://files.example.com" }, setting)).toContain("HTTPS");
    expect(providerDraftValues("s3", setting, "images").cosInternal).toBe(false);
    for (const mode of ["local", "s3", "aliyun"] as const) {
        expect(normalizeStoragePayload({ ...values, mode }, setting).cosInternal).toBe(false);
        expect(connectionInput({ ...values, mode }).cosInternal).toBe(false);
    }
});
