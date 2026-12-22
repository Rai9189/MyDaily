// src/app/components/RichTextEditor.tsx
import { useEditor, EditorContent, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Underline } from '@tiptap/extension-underline';
import { TextAlign } from '@tiptap/extension-text-align';
import { TextStyle } from '@tiptap/extension-text-style';
import { Color } from '@tiptap/extension-color';
import { Extension } from '@tiptap/core';
import { TaskList } from '@tiptap/extension-task-list';
import { TaskItem } from '@tiptap/extension-task-item';
import Picker from '@emoji-mart/react';
import data from '@emoji-mart/data';
import {
  Bold, Italic, Underline as UnderlineIcon,
  List, ListOrdered, Palette, Type, CheckSquare, Smile,
  AlignLeft, AlignCenter, AlignJustify,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// ─── FontSize extension ───────────────────────────────────────────────────────
const FontSize = Extension.create({
  name: 'fontSize',
  addGlobalAttributes() {
    return [{
      types: ['textStyle'],
      attributes: {
        fontSize: {
          default: null,
          parseHTML: (el: HTMLElement) => el.style.fontSize || null,
          renderHTML: (attrs: Record<string, any>) => {
            if (!attrs.fontSize) return {};
            return { style: `font-size: ${attrs.fontSize}` };
          },
        },
      },
    }];
  },
  addCommands() {
    return {
      setFontSize: (size: string) => ({ chain }: any) =>
        chain().setMark('textStyle', { fontSize: size }).run(),
      unsetFontSize: () => ({ chain }: any) =>
        chain().setMark('textStyle', { fontSize: null }).removeEmptyTextStyle().run(),
    } as any;
  },
});

// ─── Checklist item ───────────────────────────────────────────────────────────
// Tiptap keeps a visually hidden <span> with the item's text next to the checkbox and
// rewrites it on every keystroke. Android keyboards appear to read that as a new sentence
// and turn caps back on mid-word. The checkbox has the same text as its aria-label, so the
// span can be detached; Tiptap then updates it outside the page.
const ChecklistItem = TaskItem.extend({
  addNodeView() {
    const createView = this.parent?.();
    if (!createView) return null;
    return (props) => {
      const view = createView(props);
      (view.dom as HTMLElement).querySelector(':scope > label > span')?.remove();
      return view;
    };
  },
});

// ─── Color Picker ─────────────────────────────────────────────────────────────
const COLORS = [
  '#000000', '#374151', '#6b7280', '#ef4444', '#f97316',
  '#eab308', '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899',
  '#ffffff', '#fca5a5', '#bfdbfe', '#bbf7d0', '#fef08a',
];

function ColorPicker({ onSelect, current }: { onSelect: (c: string) => void; current: string }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  useEffect(() => {
    if (!open) return;
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPos({ top: rect.bottom + 4, left: rect.left });
  }, [open]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (!open) return;
      if (btnRef.current?.contains(e.target as Node)) return;
      if (popRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onMouseDown={(e) => { e.preventDefault(); setOpen(o => !o); }}
        title="Text color"
        className="p-1.5 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors flex flex-col items-center gap-0.5"
      >
        <Palette size={14} />
        <div className="w-3.5 h-1 rounded-sm border border-border" style={{ backgroundColor: current || '#000000' }} />
      </button>
      {open && createPortal(
        <div
          ref={popRef}
          style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 9999 }}
          className="p-2 bg-white dark:bg-card border border-border rounded-lg shadow-lg grid grid-cols-5 gap-1 w-[130px]"
        >
          {COLORS.map(c => (
            <button
              key={c} type="button"
              onMouseDown={(e) => { e.preventDefault(); onSelect(c); setOpen(false); }}
              className="w-5 h-5 rounded border border-border active:scale-90 transition-transform"
              style={{ backgroundColor: c }}
              title={c}
            />
          ))}
          <label className="col-span-5 mt-1 cursor-pointer">
            <span className="text-xs text-muted-foreground block text-center mb-1">Custom</span>
            <input
              type="color"
              defaultValue={current || '#000000'}
              onChange={(e) => { onSelect(e.target.value); setOpen(false); }}
              className="w-full h-6 cursor-pointer rounded border border-border"
            />
          </label>
        </div>,
        document.body
      )}
    </>
  );
}

// ─── Font Size Selector ───────────────────────────────────────────────────────
const SIZES = [
  { label: 'Small',  value: '12px' },
  { label: 'Normal', value: '14px' },
  { label: 'Medium', value: '16px' },
  { label: 'Large',  value: '20px' },
  { label: 'XL',     value: '24px' },
  { label: 'XXL',    value: '32px' },
];

function SizeSelector({ onSelect }: { onSelect: (s: string) => void }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  useEffect(() => {
    if (!open) return;
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPos({ top: rect.bottom + 4, left: rect.left });
  }, [open]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (!open) return;
      if (btnRef.current?.contains(e.target as Node)) return;
      if (popRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onMouseDown={(e) => { e.preventDefault(); setOpen(o => !o); }}
        title="Font size"
        className="p-1.5 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors flex items-center gap-0.5"
      >
        <Type size={14} />
        <svg width="8" height="8" viewBox="0 0 8 8" className="opacity-60">
          <path d="M4 6L1 2h6z" fill="currentColor" />
        </svg>
      </button>
      {open && createPortal(
        <div
          ref={popRef}
          style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 9999 }}
          className="bg-white dark:bg-card border border-border rounded-lg shadow-lg overflow-hidden min-w-[100px]"
        >
          {SIZES.map(s => (
            <button
              key={s.value} type="button"
              onMouseDown={(e) => { e.preventDefault(); onSelect(s.value); setOpen(false); }}
              className="w-full px-3 py-1.5 text-left hover:bg-muted transition-colors flex items-center justify-between gap-4"
            >
              <span className="text-muted-foreground text-xs">{s.label}</span>
              <span style={{ fontSize: Math.min(parseInt(s.value), 18) + 'px' }} className="text-foreground font-medium leading-tight">A</span>
            </button>
          ))}
        </div>,
        document.body
      )}
    </>
  );
}

// ─── Emoji Picker Button ──────────────────────────────────────────────────────
function EmojiPickerButton({ onSelect }: { onSelect: (emoji: string) => void }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  useEffect(() => {
    if (!open) return;
    const btn = btnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const pickerWidth = 352;
    const viewportWidth = window.innerWidth;
    const left = rect.left + pickerWidth > viewportWidth
      ? Math.max(8, viewportWidth - pickerWidth - 8)
      : rect.left;
    setPos({ top: rect.bottom + 4, left });
  }, [open]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (!open) return;
      if (btnRef.current?.contains(e.target as Node)) return;
      if (pickerRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const isDark = document.documentElement.classList.contains('dark');

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        title="Insert emoji"
        onMouseDown={(e) => { e.preventDefault(); setOpen(o => !o); }}
        className="p-1.5 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
      >
        <Smile size={14} />
      </button>
      {open && createPortal(
        <div
          ref={pickerRef}
          style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 9999 }}
        >
          <Picker
            data={data}
            theme={isDark ? 'dark' : 'light'}
            onEmojiSelect={(emoji: any) => {
              onSelect(emoji.native);
              setOpen(false);
            }}
          />
        </div>,
        document.body
      )}
    </>
  );
}

// ─── Divider ──────────────────────────────────────────────────────────────────
function Divider() {
  return <div className="w-px h-5 bg-border mx-0.5 self-center" />;
}

// ─── Toolbar ─────────────────────────────────────────────────────────────────
function Toolbar({
  editor,
  onColorSelect,
  currentColor,
  onEmojiSelect,
}: {
  editor: ReturnType<typeof useEditor>;
  onColorSelect: (c: string) => void;
  currentColor: string;
  onEmojiSelect: (emoji: string) => void;
}) {
  const editorState = useEditorState({
    editor,
    selector: (ctx) => ({
      bold:        ctx.editor.isActive('bold'),
      italic:      ctx.editor.isActive('italic'),
      underline:   ctx.editor.isActive('underline'),
      bulletList:  ctx.editor.isActive('bulletList'),
      orderedList: ctx.editor.isActive('orderedList'),
      taskList:    ctx.editor.isActive('taskList'),
      alignLeft:    ctx.editor.isActive({ textAlign: 'left' }),
      alignCenter:  ctx.editor.isActive({ textAlign: 'center' }),
      alignJustify: ctx.editor.isActive({ textAlign: 'justify' }),
    }),
  });

  if (!editor || !editorState) return null;

  const btnClass = (active: boolean) =>
    `p-1.5 rounded-md transition-colors ${active
      ? 'bg-primary text-primary-foreground'
      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
    }`;

  return (
    <div className="flex items-center flex-wrap gap-0.5 px-2 py-1.5 border-b border-input bg-muted/30">
      <button type="button" title="Bold (Ctrl+B)"
        onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleBold().run(); }}
        className={btnClass(editorState.bold)}>
        <Bold size={14} />
      </button>
      <button type="button" title="Italic (Ctrl+I)"
        onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleItalic().run(); }}
        className={btnClass(editorState.italic)}>
        <Italic size={14} />
      </button>
      <button type="button" title="Underline (Ctrl+U)"
        onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleUnderline().run(); }}
        className={btnClass(editorState.underline)}>
        <UnderlineIcon size={14} />
      </button>

      <Divider />

      <button type="button" title="Align left"
        onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().setTextAlign('left').run(); }}
        className={btnClass(editorState.alignLeft)}>
        <AlignLeft size={14} />
      </button>
      <button type="button" title="Align center"
        onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().setTextAlign('center').run(); }}
        className={btnClass(editorState.alignCenter)}>
        <AlignCenter size={14} />
      </button>
      <button type="button" title="Justify"
        onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().setTextAlign('justify').run(); }}
        className={btnClass(editorState.alignJustify)}>
        <AlignJustify size={14} />
      </button>

      <Divider />

      <SizeSelector onSelect={(s) => editor.chain().focus().setFontSize(s).run()} />
      <ColorPicker onSelect={onColorSelect} current={currentColor} />

      <Divider />

      <button type="button" title="Bullet list"
        onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleBulletList().run(); }}
        className={btnClass(editorState.bulletList)}>
        <List size={14} />
      </button>
      <button type="button" title="Numbered list"
        onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleOrderedList().run(); }}
        className={btnClass(editorState.orderedList)}>
        <ListOrdered size={14} />
      </button>
      <button type="button" title="Checklist"
        onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleTaskList().run(); }}
        className={btnClass(editorState.taskList)}>
        <CheckSquare size={14} />
      </button>

      <Divider />

      <EmojiPickerButton onSelect={onEmojiSelect} />
    </div>
  );
}

// ─── Main RichTextEditor ──────────────────────────────────────────────────────
interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  disabled?: boolean;
  maxLength?: number;
  minHeight?: number;
  maxHeight?: number;
}

export function RichTextEditor({
  value, onChange, placeholder = 'Write here...', disabled = false,
  maxLength, minHeight = 160, maxHeight,
}: RichTextEditorProps) {
  const [currentColor, setCurrentColor] = useState('#000000');
  const [hasContent, setHasContent] = useState(false);

  const editorHasContent = (html: string) =>
    html !== '' && html !== '<p></p>';

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: false }),
      Underline,
      TextStyle,
      Color,
      FontSize,
      TextAlign.configure({ types: ['paragraph'] }),
      TaskList,
      ChecklistItem.configure({ nested: true }),
    ],
    content: value || '',
    editable: !disabled,
    onUpdate({ editor }) {
      const html = editor.getHTML();
      const text = editor.getText();
      setHasContent(editorHasContent(html));
      if (maxLength && text.length > maxLength) return;
      onChange(html);
    },
    onSelectionUpdate({ editor }) {
      setHasContent(editorHasContent(editor.getHTML()));
    },
    editorProps: {
      attributes: { class: 'outline-none' },
    },
  });

  // Toggle editability in place. Recreating the editor on `disabled` (as the
  // save button does while submitting) rebuilt it from React state and dropped
  // any edit the mobile keyboard hadn't flushed yet (composition/autocorrect).
  // useEditor can hand back an instance it has already destroyed (its 1ms
  // scheduleDestroy fires before a slow mount/route transition finishes);
  // touching one throws, so skip it — the replacement re-runs these effects.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setEditable(!disabled, false);
  }, [editor, disabled]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (editor.getHTML() !== value) {
      editor.commands.setContent(value || '');
      setHasContent(editorHasContent(editor.getHTML()));
    }
  }, [value, editor]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    setHasContent(editorHasContent(editor.getHTML()));
  }, [editor]);

  const handleColorSelect = (color: string) => {
    setCurrentColor(color);
    editor?.chain().focus().setColor(color).run();
  };

  const handleEmojiSelect = (emoji: string) => {
    editor?.chain().focus().insertContent(emoji).run();
  };

  if (!editor) return null;

  return (
    <div className={`rounded-md border border-input bg-background transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
      {!disabled && (
        <div className="rounded-t-md overflow-hidden border-b border-border">
          <Toolbar
            editor={editor}
            onColorSelect={handleColorSelect}
            currentColor={currentColor}
            onEmojiSelect={handleEmojiSelect}
          />
        </div>
      )}

      <div
        className={`relative rounded-b-md ${maxHeight ? 'overflow-y-auto overflow-x-hidden' : 'overflow-hidden'}`}
        style={{ minHeight: `${minHeight}px`, ...(maxHeight ? { maxHeight: `${maxHeight}px` } : {}) }}
      >
        <style>{`
          .rte-content { outline: none; padding: 12px; min-height: ${minHeight}px; font-size: 14px; line-height: 1.6; color: inherit; }
          .rte-content p { margin: 0.25rem 0; }
          .rte-content p:first-child { margin-top: 0; }
          .rte-content strong { font-weight: 700; }
          .rte-content em { font-style: italic; }
          .rte-content u { text-decoration: underline; }
          .rte-content ul { list-style-type: disc !important; padding-left: 1.5rem !important; margin: 0.5rem 0 !important; }
          .rte-content ol { list-style-type: decimal !important; padding-left: 1.5rem !important; margin: 0.5rem 0 !important; }
          .rte-content li { margin: 0.2rem 0 !important; display: list-item !important; }
          .rte-content li p { margin: 0 !important; }
          .rte-content ul[data-type="taskList"] { list-style: none !important; padding-left: 0.25rem !important; }
          .rte-content ul[data-type="taskList"] li { display: flex !important; align-items: flex-start !important; gap: 0.5rem; }
          .rte-content ul[data-type="taskList"] li > label { display: flex; align-items: center; margin-top: 0.2rem; flex-shrink: 0; }
          .rte-content ul[data-type="taskList"] li > label input[type="checkbox"] { accent-color: hsl(var(--primary)); width: 14px; height: 14px; cursor: pointer; }
          .rte-content ul[data-type="taskList"] li[data-checked="true"] > div { text-decoration: line-through; opacity: 0.55; }
          .rte-content ul[data-type="taskList"] li > div { flex: 1; }
          .rte-content ul[data-type="taskList"] li > div p { margin: 0 !important; }
        `}</style>

        <EditorContent editor={editor} className="rte-content" />

        {!hasContent && (
          <p className="absolute top-3 left-3 text-sm text-muted-foreground pointer-events-none select-none">
            {placeholder}
          </p>
        )}
      </div>
    </div>
  );
}

export { stripHtml } from '../../lib/stripHtml';
