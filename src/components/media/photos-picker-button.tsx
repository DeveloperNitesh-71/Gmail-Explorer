"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Images, Loader2, X } from "lucide-react";
import type { ConnectedAccountSafe } from "@/types/database";
import { Button } from "@/components/ui/button";

export function PhotosPickerButton({
  accounts,
  selectedAccountId,
}: {
  accounts: ConnectedAccountSafe[];
  selectedAccountId?: string;
}) {
  const router = useRouter();
  const [targetAccountId, setTargetAccountId] = React.useState(
    selectedAccountId && selectedAccountId !== "all"
      ? selectedAccountId
      : (accounts[0]?.id ?? "")
  );
  const [modalOpen, setModalOpen] = React.useState(false);
  const [creating, setCreating] = React.useState(false);
  const [activeSession, setActiveSession] = React.useState<{
    sessionId: string;
    pickerUri: string;
  } | null>(null);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const pollSession = React.useCallback(
    async (sessionId: string): Promise<boolean> => {
      try {
        const res = await fetch(
          `/api/photos/sessions?sessionId=${encodeURIComponent(sessionId)}`
        );
        const data = await res.json();
        if (!res.ok) {
          setErrorMessage(data.error ?? "Failed to check Picker status.");
          return true; // stop polling on error
        }
        if (data.mediaItemsSet) {
          setStatusMessage(
            `Imported ${data.importedCount ?? 0} item${data.importedCount === 1 ? "" : "s"} from Google Photos.`
          );
          setActiveSession(null);
          router.refresh();
          setTimeout(() => {
            setModalOpen(false);
          }, 1200);
          return true;
        }
        return false;
      } catch {
        setErrorMessage("Network error checking Google Photos Picker.");
        return true;
      }
    },
    [router]
  );

  React.useEffect(() => {
    if (!activeSession) return;
    const timer = window.setInterval(async () => {
      const done = await pollSession(activeSession.sessionId);
      if (done) {
        window.clearInterval(timer);
      }
    }, 3500);
    return () => window.clearInterval(timer);
  }, [activeSession, pollSession]);

  const startPicker = async () => {
    if (!targetAccountId) return;
    setCreating(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await fetch("/api/photos/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: targetAccountId }),
      });
      const data = await res.json();
      if (!res.ok || !data.pickerUri) {
        setErrorMessage(
          data.error ?? "Unable to start Google Photos Picker session."
        );
        return;
      }

      setActiveSession({
        sessionId: data.sessionId,
        pickerUri: data.pickerUri,
      });
      setStatusMessage(
        "Select photos/videos in the Google Photos window, then return here."
      );
      window.open(data.pickerUri, "_blank", "noopener,noreferrer");
    } catch {
      setErrorMessage("Network error starting Google Photos Picker.");
    } finally {
      setCreating(false);
    }
  };

  if (accounts.length === 0) return null;

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {
          setErrorMessage(null);
          setStatusMessage(null);
          setModalOpen(true);
        }}
      >
        <Images className="h-3.5 w-3.5 text-accent" />
        <span>Google Photos Picker</span>
      </Button>

      {modalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Google Photos Picker"
          onClick={() => {
            if (!creating) {
              setActiveSession(null);
              setModalOpen(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-border-strong bg-surface shadow-2xl overflow-hidden"
          >
            <div className="h-11 px-4 border-b border-border-subtle bg-surface-alt flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">
                Import from Google Photos
              </span>
              <button
                type="button"
                aria-label="Close Google Photos Picker dialog"
                onClick={() => {
                  setActiveSession(null);
                  setModalOpen(false);
                }}
                className="h-7 w-7 rounded-md hover:bg-hover flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 space-y-4 text-xs">
              <p className="text-ink-secondary leading-relaxed">
                Uses the official Google Photos Picker API so you choose exactly
                which photos and videos to connect into Unified Cloud Explorer.
              </p>

              <div className="space-y-1.5">
                <label
                  htmlFor="pickerAccount"
                  className="text-xs font-medium text-ink-secondary"
                >
                  Google Account
                </label>
                <select
                  id="pickerAccount"
                  value={targetAccountId}
                  disabled={Boolean(activeSession)}
                  onChange={(e) => setTargetAccountId(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-sm text-ink"
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.account_label
                        ? `${acc.account_label} (${acc.email})`
                        : acc.email}
                    </option>
                  ))}
                </select>
              </div>

              {errorMessage ? (
                <div className="rounded-md border border-red-500/25 bg-red-500/10 px-3 py-2 text-red-700 dark:text-red-300">
                  {errorMessage}
                </div>
              ) : null}

              {statusMessage ? (
                <div className="rounded-md border border-accent/25 bg-selected px-3 py-2 text-ink flex items-center gap-2">
                  {activeSession ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0 text-accent" />
                  ) : null}
                  <span>{statusMessage}</span>
                </div>
              ) : null}

              {activeSession ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <a
                    href={activeSession.pickerUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-accent hover:underline font-medium"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Reopen Google Photos Picker
                  </a>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => pollSession(activeSession.sessionId)}
                  >
                    Check Selection
                  </Button>
                </div>
              ) : (
                <div className="flex justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={creating}
                    onClick={startPicker}
                  >
                    {creating ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Opening…
                      </>
                    ) : (
                      <>
                        <Images className="h-3.5 w-3.5" />
                        Open Google Photos Picker
                      </>
                    )}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
