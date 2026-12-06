import * as React from 'react';
import { Save, Trash2, X } from 'lucide-react';
import { Button } from '../../components/ui/button.tsx';
import { cn } from '../../lib/utils.ts';
import type { SavedPromptTemplate } from '../../shared/types.ts';

export interface CustomPromptInputProps {
  isOpen: boolean;
  templates: SavedPromptTemplate[];
  instructionText: string;
  onInstructionChange: (text: string) => void;
  onRun: (instruction: string) => void;
  onSave: (name: string, instruction: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export function CustomPromptInput({
  isOpen,
  templates,
  instructionText,
  onInstructionChange,
  onRun,
  onSave,
  onDelete,
  onClose,
}: CustomPromptInputProps): React.JSX.Element | null {
  const [showSaveDialog, setShowSaveDialog] = React.useState(false);
  const [saveName, setSaveName] = React.useState('');
  const [selectedTemplateId, setSelectedTemplateId] = React.useState<string | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    if (isOpen) {
      textareaRef.current?.focus();
    }
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const handleSave = (): void => {
    const name = saveName.trim();
    const instruction = instructionText.trim();
    if (name.length > 0 && instruction.length > 0) {
      onSave(name, instruction);
      setShowSaveDialog(false);
      setSaveName('');
    }
  };

  return (
    <div
      data-allow-mousedown="true"
      data-slot="custom-prompt-input"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Custom prompt"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (showSaveDialog) {
            setShowSaveDialog(false);
            setSaveName('');
          } else {
            onClose();
          }
        }
      }}
    >
      <div className="w-[380px] max-w-full rounded-xl border border-border bg-popover text-popover-foreground shadow-xl animate-in fade-in-0 zoom-in-95 duration-150">
        <div className="flex items-center justify-between border-b border-border p-4">
          <h2 className="text-13 font-semibold text-popover-foreground">Custom prompt</h2>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="Close"
            onClick={onClose}
            className="text-muted-foreground"
          >
            <X className="size-4" />
          </Button>
        </div>

        <div className="space-y-4 p-4">
          <div>
            <label
              htmlFor="custom-prompt-instruction"
              className="mb-1.5 block text-11 font-medium text-foreground"
            >
              Instruction
            </label>
            <textarea
              ref={textareaRef}
              id="custom-prompt-instruction"
              value={instructionText}
              onChange={(event) => {
                onInstructionChange(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault();
                  const instruction = instructionText.trim();
                  if (instruction.length > 0) {
                    onRun(instruction);
                  }
                }
              }}
              placeholder="Enter your instruction (e.g., 'Extract all email addresses')"
              className="h-24 w-full resize-none rounded-sm border border-input bg-background p-2 text-12 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring"
              maxLength={2000}
            />
            <p className="mt-1 text-right text-10 text-muted-foreground">
              {instructionText.length}/2000
            </p>
          </div>

          <div className="flex items-center justify-between gap-2">
            <Button
              size="sm"
              onClick={() => {
                const instruction = instructionText.trim();
                if (instruction.length > 0) {
                  onRun(instruction);
                }
              }}
              disabled={instructionText.trim().length === 0}
              className="flex-1"
            >
              Run (Ctrl+Enter)
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setShowSaveDialog(true);
              }}
              disabled={instructionText.trim().length === 0}
              className="flex-1"
            >
              <Save className="mr-1.5 size-3.5" />
              Save as template
            </Button>
          </div>

          {templates.length > 0 ? (
            <div className="space-y-2">
              <span className="text-11 font-medium text-muted-foreground">Saved templates</span>
              <div className="max-h-40 space-y-1.5 overflow-y-auto">
                {templates.map((template) => (
                  <div
                    key={template.id}
                    className={cn(
                      'flex items-center gap-2 rounded-sm border p-2 transition-colors',
                      selectedTemplateId === template.id
                        ? 'border-accent bg-accent'
                        : 'border-border hover:bg-accent/50',
                    )}
                  >
                    <button
                      type="button"
                      className="flex-1 truncate text-left text-12 text-foreground"
                      onClick={() => {
                        setSelectedTemplateId(template.id);
                        onInstructionChange(template.instruction);
                      }}
                    >
                      {template.name}
                    </button>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label={`Delete ${template.name}`}
                      onClick={() => {
                        onDelete(template.id);
                        if (selectedTemplateId === template.id) {
                          setSelectedTemplateId(null);
                        }
                      }}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 border-t border-border pt-2">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </div>
      </div>

      {showSaveDialog ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Save template"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowSaveDialog(false);
              setSaveName('');
            }
          }}
        >
          <div className="w-[360px] max-w-full rounded-xl border border-border bg-popover p-4 shadow-xl">
            <h3 className="mb-4 text-13 font-semibold text-popover-foreground">Save as template</h3>
            <label
              htmlFor="template-name"
              className="mb-1.5 block text-11 font-medium text-foreground"
            >
              Template name
            </label>
            <input
              id="template-name"
              type="text"
              value={saveName}
              onChange={(event) => {
                setSaveName(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  handleSave();
                }
                if (event.key === 'Escape') {
                  setShowSaveDialog(false);
                  setSaveName('');
                }
              }}
              placeholder="e.g., Tweet generator"
              maxLength={100}
              className="h-8 w-full rounded-sm border border-input bg-background px-2.5 text-12 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring"
              autoFocus
            />
            <div className="mt-4 flex justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setShowSaveDialog(false);
                  setSaveName('');
                }}
              >
                Cancel
              </Button>
              <Button size="sm" onClick={handleSave} disabled={saveName.trim().length === 0}>
                Save
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
