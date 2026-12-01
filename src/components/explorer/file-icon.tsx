import {
  File,
  FileArchive,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
  Presentation,
} from "lucide-react";
import { cn } from "@/lib/utils";

export function FileTypeIcon({
  kind,
  mimeType,
  className,
}: {
  kind: "folder" | "file";
  mimeType: string;
  className?: string;
}) {
  if (kind === "folder") {
    return (
      <Folder
        className={cn(
          "text-amber-500 fill-amber-400/30 dark:text-amber-400 dark:fill-amber-400/20",
          className
        )}
      />
    );
  }

  if (mimeType === "application/vnd.google-apps.spreadsheet") {
    return (
      <FileSpreadsheet
        className={cn("text-emerald-600 dark:text-emerald-400", className)}
      />
    );
  }

  if (mimeType === "application/vnd.google-apps.presentation") {
    return (
      <Presentation
        className={cn("text-amber-600 dark:text-amber-400", className)}
      />
    );
  }

  if (mimeType.startsWith("image/")) {
    return (
      <FileImage className={cn("text-sky-600 dark:text-sky-400", className)} />
    );
  }

  if (mimeType.startsWith("video/")) {
    return (
      <FileVideo
        className={cn("text-purple-600 dark:text-purple-400", className)}
      />
    );
  }

  if (mimeType.startsWith("audio/")) {
    return (
      <FileAudio
        className={cn("text-pink-600 dark:text-pink-400", className)}
      />
    );
  }

  if (mimeType.includes("zip") || mimeType.includes("compressed")) {
    return (
      <FileArchive
        className={cn("text-orange-600 dark:text-orange-400", className)}
      />
    );
  }

  if (
    mimeType === "application/pdf" ||
    mimeType === "application/vnd.google-apps.document" ||
    mimeType.includes("text") ||
    mimeType.includes("document")
  ) {
    return (
      <FileText className={cn("text-blue-600 dark:text-blue-400", className)} />
    );
  }

  return <File className={cn("text-ink-secondary", className)} />;
}
