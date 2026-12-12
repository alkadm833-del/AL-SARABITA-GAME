import React, { useState } from 'react';
import { BookOpen, Edit3, Plus, Trash2 } from 'lucide-react';
import type { CustomWordList, DifficultyLevel, WordEntry } from '../../shared/types.ts';
import { BUILTIN_WORDS, WORD_CATEGORIES } from '../../shared/wordBank.ts';
import { api } from '../services/api.ts';

interface WordLibraryPanelProps {
  customLists: CustomWordList[];
  onRefreshLists: () => void;
  onNotify: (title: string, msg: string) => void;
}

export const WordLibraryPanel: React.FC<WordLibraryPanelProps> = ({
  customLists,
  onRefreshLists,
  onNotify,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('الحيوانات');
  const [selectedDiff, setSelectedDiff] = useState<DifficultyLevel | 'ALL'>('ALL');

  // Custom list editor state
  const [editingListId, setEditingListId] = useState<string | undefined>(undefined);
  const [listName, setListName] = useState('');
  const [draftWords, setDraftWords] = useState<Partial<WordEntry>[]>([]);
  const [newWord, setNewWord] = useState('');
  const [newSimilar, setNewSimilar] = useState('');
  const [newDifficulty, setNewDifficulty] = useState<DifficultyLevel>('MEDIUM');

  const visibleBuiltin = BUILTIN_WORDS.filter(
    (w) =>
      w.category === selectedCategory &&
      (selectedDiff === 'ALL' || w.difficulty === selectedDiff),
  );

  const handleAddDraftWord = () => {
    if (!newWord.trim()) return;
    setDraftWords((prev) => [
      ...prev,
      {
        id: `cw_${Date.now()}_${prev.length}`,
        word: newWord.trim(),
        similarWord: newSimilar.trim() || undefined,
        category: listName.trim() || 'مخصص',
        difficulty: newDifficulty,
      },
    ]);
    setNewWord('');
    setNewSimilar('');
  };

  const handleSaveList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!listName.trim() || draftWords.length === 0) {
      onNotify('تنبيه', 'أدخل اسم القائمة وأضف كلمة واحدة على الأقل');
      return;
    }
    try {
      await api.saveCustomList({ id: editingListId, name: listName, words: draftWords });
      onNotify('مكتبة الكلمات', 'تم حفظ القائمة المخصصة بنجاح');
      setEditingListId(undefined);
      setListName('');
      setDraftWords([]);
      onRefreshLists();
    } catch (err) {
      onNotify('خطأ', err instanceof Error ? err.message : 'فشل الحفظ');
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6">
      {/* Built-in 16 Categories Word Bank */}
      <div className="lg:col-span-7 p-6 rounded-3xl bg-[#100E18] border border-white/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-black text-white flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-violet-400" />
            <span>مكتبة الكلمات الرسمية ({BUILTIN_WORDS.length} كلمة)</span>
          </h2>
          <select
            value={selectedDiff}
            onChange={(e) => setSelectedDiff(e.target.value as DifficultyLevel | 'ALL')}
            className="px-3 py-1.5 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
          >
            <option value="ALL">جميع الصعوبات</option>
            <option value="EASY">EASY</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="HARD">HARD</option>
            <option value="EXPERT">EXPERT</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {WORD_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                selectedCategory === cat
                  ? 'bg-violet-700 text-white'
                  : 'bg-black/40 border border-white/10 text-zinc-300'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="grid sm:grid-cols-2 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
          {visibleBuiltin.map((w) => (
            <div
              key={w.id}
              className="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between"
            >
              <div>
                <p className="font-bold text-sm text-white">{w.word}</p>
                {w.similarWord && (
                  <p className="text-[11px] text-zinc-400">شبيهتها: {w.similarWord}</p>
                )}
              </div>
              <span className="text-[11px] font-mono-code text-violet-300">{w.difficulty}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Custom Lists Manager */}
      <div className="lg:col-span-5 space-y-6">
        <form
          onSubmit={handleSaveList}
          className="p-5 rounded-3xl bg-[#100E18] border border-white/10 space-y-3"
        >
          <h3 className="text-base font-extrabold text-white">
            {editingListId ? 'تعديل قائمة مخصصة' : 'إنشاء قائمة كلمات مخصصة'}
          </h3>

          <input
            type="text"
            value={listName}
            onChange={(e) => setListName(e.target.value)}
            placeholder="اسم القائمة (مثال: جلسة الشباب)"
            className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
          />

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={newWord}
              onChange={(e) => setNewWord(e.target.value)}
              placeholder="الكلمة السرية"
              className="px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
            />
            <input
              type="text"
              value={newSimilar}
              onChange={(e) => setNewSimilar(e.target.value)}
              placeholder="كلمة مشابهة (اختياري)"
              className="px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
            />
          </div>

          <div className="flex gap-2">
            <select
              value={newDifficulty}
              onChange={(e) => setNewDifficulty(e.target.value as DifficultyLevel)}
              className="px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
            >
              <option value="EASY">EASY</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="HARD">HARD</option>
              <option value="EXPERT">EXPERT</option>
            </select>
            <button
              type="button"
              onClick={handleAddDraftWord}
              className="flex-1 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة كلمة للقائمة</span>
            </button>
          </div>

          {draftWords.length > 0 && (
            <div className="space-y-1.5 max-h-36 overflow-y-auto">
              {draftWords.map((dw, idx) => (
                <div
                  key={dw.id ?? idx}
                  className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-black/40 text-xs"
                >
                  <span className="text-white">
                    {dw.word} {dw.similarWord ? `(${dw.similarWord})` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftWords((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-rose-400 cursor-pointer"
                  >
                    حذف
                  </button>
                </div>
              ))}
            </div>
          )}

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-violet-700 hover:bg-violet-600 text-white text-sm font-bold cursor-pointer"
          >
            حفظ القائمة المخصصة
          </button>
        </form>

        <div className="p-5 rounded-3xl bg-[#100E18] border border-white/10 space-y-3">
          <h4 className="text-sm font-bold text-white">قوائمك المحفوظة ({customLists.length})</h4>
          {customLists.length === 0 ? (
            <p className="text-xs text-zinc-400">لم تقم بإنشاء قوائم مخصصة بعد.</p>
          ) : (
            customLists.map((list) => (
              <div
                key={list.id}
                className="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between"
              >
                <div>
                  <p className="text-sm font-bold text-white">{list.name}</p>
                  <p className="text-xs text-zinc-400">{list.words.length} كلمة</p>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingListId(list.id);
                      setListName(list.name);
                      setDraftWords(list.words);
                    }}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-zinc-300 cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteCustomList(list.id);
                      onRefreshLists();
                    }}
                    className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-800 text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
