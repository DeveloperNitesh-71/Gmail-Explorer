import { describe, expect, it } from "vitest";
import {
  GOOGLE_NATIVE_EXPORTS,
  classifyDriveFile,
  getDefaultExportTarget,
} from "@/lib/google/drive";

describe("Google Drive MIME Classification & Export Mapping", () => {
  it("classifies images, videos, audio, documents, archives, and Google-native types", () => {
    expect(classifyDriveFile("image/png")).toEqual({
      category: "image",
      isGoogleNative: false,
    });
    expect(classifyDriveFile("video/mp4")).toEqual({
      category: "video",
      isGoogleNative: false,
    });
    expect(classifyDriveFile("audio/mpeg")).toEqual({
      category: "audio",
      isGoogleNative: false,
    });
    expect(classifyDriveFile("application/pdf")).toEqual({
      category: "document",
      isGoogleNative: false,
    });
    expect(classifyDriveFile("application/zip")).toEqual({
      category: "archive",
      isGoogleNative: false,
    });
    expect(
      classifyDriveFile("application/vnd.google-apps.document")
    ).toEqual({
      category: "google_native",
      isGoogleNative: true,
    });
    expect(classifyDriveFile("application/octet-stream")).toEqual({
      category: "other",
      isGoogleNative: false,
    });
  });

  it("provides valid export targets for Google Workspace files", () => {
    expect(
      getDefaultExportTarget("application/vnd.google-apps.document")?.mimeType
    ).toBe("application/pdf");
    expect(
      getDefaultExportTarget("application/vnd.google-apps.spreadsheet")
        ?.extension
    ).toBe("xlsx");
    expect(
      GOOGLE_NATIVE_EXPORTS["application/vnd.google-apps.presentation"]
    ).toHaveLength(2);
    expect(getDefaultExportTarget("image/jpeg")).toBeNull();
  });
});
