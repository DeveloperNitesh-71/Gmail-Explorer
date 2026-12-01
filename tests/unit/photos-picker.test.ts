import { describe, expect, it } from "vitest";
import {
  buildPhotosMediaFetchUrl,
  mapPickedMediaItemToFileRow,
} from "@/lib/google/photos-picker";

describe("Google Photos Picker Media Helpers", () => {
  it("constructs thumbnail, photo download, and video stream URLs cleanly", () => {
    const base = "https://lh3.googleusercontent.com/picker-item-abc=w200";
    expect(
      buildPhotosMediaFetchUrl(base, { mode: "thumbnail", isVideo: false })
    ).toBe("https://lh3.googleusercontent.com/picker-item-abc=w480-h480-c");
    expect(
      buildPhotosMediaFetchUrl(base, { mode: "download", isVideo: false })
    ).toBe("https://lh3.googleusercontent.com/picker-item-abc=d");
    expect(
      buildPhotosMediaFetchUrl(base, { mode: "preview", isVideo: true })
    ).toBe("https://lh3.googleusercontent.com/picker-item-abc=dv");
  });

  it("maps picked photo and video items to normalized files rows with google_photos source", () => {
    const photoRow = mapPickedMediaItemToFileRow(
      "user-1",
      "acc-1",
      {
        id: "media-photo-1",
        type: "PHOTO",
        createTime: "2026-11-20T12:00:00Z",
        mediaFile: {
          baseUrl: "https://lh3.googleusercontent.com/photo1",
          mimeType: "image/jpeg",
          filename: "IMG_1024.JPG",
          mediaFileMetadata: {
            width: 4032,
            height: 3024,
            cameraMake: "Google",
            cameraModel: "Pixel 9",
          },
        },
      },
      "2026-12-01T16:00:00Z"
    );

    expect(photoRow.source_provider).toBe("google_photos");
    expect(photoRow.file_category).toBe("image");
    expect(photoRow.name).toBe("IMG_1024.JPG");
    expect(photoRow.camera_model).toBe("Pixel 9");
    expect(photoRow.can_download).toBe(true);
    expect(photoRow.can_trash).toBe(false);
    expect(photoRow.can_delete).toBe(false);

    const videoRow = mapPickedMediaItemToFileRow(
      "user-1",
      "acc-1",
      {
        id: "media-video-99",
        type: "VIDEO",
        createTime: "2026-11-22T12:00:00Z",
        mediaFile: {
          baseUrl: "https://lh3.googleusercontent.com/vid99",
          mimeType: "video/mp4",
        },
      },
      "2026-12-01T16:00:00Z"
    );

    expect(videoRow.file_category).toBe("video");
    expect(videoRow.name).toContain("PhotoVideo_");
  });
});
