import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Upload } from "lucide-react";
import { DuplicateDocumentError, importDocument, PasswordRequiredError } from "@/lib/importDoc";
import { useApp } from "@/store/appStore";
import { Button, Modal } from "@/components/ui";
import type { ImportOptions, StoredDocument } from "@/types";

interface PendingDuplicate {
  file: File;
  existingId: string;
  title: string;
  password?: string;
}

export function ImportButton({
  label = "Import document",
  variant = "primary",
  compact = false,
  onImported,
}: {
  label?: string;
  variant?: "default" | "primary" | "ghost" | "danger";
  compact?: boolean;
  onImported?: (doc: StoredDocument) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [duplicate, setDuplicate] = useState<PendingDuplicate | null>(null);
  const [passwordFor, setPasswordFor] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const notify = useApp((state) => state.notify);
  const setBusyGlobal = useApp((state) => state.setBusy);

  async function process(file: File, options: ImportOptions = {}): Promise<"ok" | "stop" | "error"> {
    try {
      const result = await importDocument(file, options);
      for (const warning of result.warnings) notify(warning, "info");
      notify(`${result.document.title} imported · ${result.document.format.toUpperCase()}`, "success");
      onImported?.(result.document);
      return "ok";
    } catch (error) {
      if (error instanceof DuplicateDocumentError) {
        setDuplicate({ file, existingId: error.existingId, title: error.title, password: options.password });
        return "stop";
      }
      if (error instanceof PasswordRequiredError) {
        setPasswordFor(file);
        setPassword("");
        return "stop";
      }
      notify(error instanceof Error ? error.message : String(error), "error");
      return "error";
    }
  }

  async function handleFiles(incoming: FileList | File[], options: ImportOptions = {}) {
    const list = Array.from(incoming);
    if (!list.length) return;
    setFiles(list);
    setBusy(true);
    setBusyGlobal(true);
    try {
      for (const file of list) {
        const result = await process(file, options);
        if (result === "stop") break;
      }
    } finally {
      setBusy(false);
      setBusyGlobal(false);
      setFiles([]);
      if (input.current) input.current.value = "";
    }
  }

  function onInput(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files) void handleFiles(event.target.files);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files) void handleFiles(event.dataTransfer.files);
  }

  async function resolveDuplicate(action: "replace" | "keep-both" | "skip") {
    const pending = duplicate;
    setDuplicate(null);
    if (!pending) return;
    await process(pending.file, {
      duplicateAction: action,
      replaceId: action === "replace" ? pending.existingId : undefined,
      password: pending.password,
    });
  }

  async function retryPassword() {
    const file = passwordFor;
    setPasswordFor(null);
    if (!file) return;
    await process(file, { password, duplicateAction: "ask" });
  }

  return (
    <>
      <div onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop} className={dragging ? "rounded-lg outline outline-2 outline-dashed outline-[var(--accent)]" : ""}>
        <input
          ref={input}
          type="file"
          accept=".pdf,.epub,.txt,.md,.markdown,.docx,application/pdf,application/epub+zip,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          multiple
          className="sr-only"
          onChange={onInput}
          aria-label="Choose documents to import"
        />
        <Button variant={variant} disabled={busy} onClick={() => input.current?.click()} aria-label={label}>
          <Upload size={16} />
          {!compact && (busy ? `Importing ${files.length || 1}…` : label)}
        </Button>
      </div>

      <Modal
        open={Boolean(duplicate)}
        title="Duplicate document"
        description={`“${duplicate?.title ?? ""}” is already in your library.`}
        onClose={() => setDuplicate(null)}
        width="sm"
        footer={<Button onClick={() => setDuplicate(null)}>Cancel</Button>}
      >
        <div className="grid gap-2 sm:grid-cols-3">
          <Button onClick={() => void resolveDuplicate("replace")}>Replace</Button>
          <Button variant="primary" onClick={() => void resolveDuplicate("keep-both")}>Keep both</Button>
          <Button onClick={() => void resolveDuplicate("skip")}>Skip</Button>
        </div>
        <p className="mt-3 text-xs" style={{ color: "var(--muted)" }}>
          Replace keeps the existing reading position and annotations. Keep both creates a separate document ID.
        </p>
      </Modal>

      <Modal
        open={Boolean(passwordFor)}
        title="Password-protected document"
        description="The password stays in this session and is never saved or synced."
        onClose={() => setPasswordFor(null)}
        width="sm"
        footer={
          <>
            <Button onClick={() => setPasswordFor(null)}>Cancel</Button>
            <Button variant="primary" onClick={() => void retryPassword()} disabled={!password}>Open</Button>
          </>
        }
      >
        <label className="block space-y-2">
          <span className="label">Document password</span>
          <input className="input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="off" />
        </label>
      </Modal>
    </>
  );
}
