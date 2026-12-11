import { useState } from 'react';
import {
  Check,
  Coins,
  Heart,
  ShoppingBag,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import type { AppState, CompanionOwned, ShopItem } from '../types';
import { COMPANION_CATALOG, SHOP_ITEMS } from '../data/seed';
import { getCompanionStats } from '../lib/engine';
import { sfx } from '../lib/audio';
import { CompanionSvg, EggSvg } from './CompanionSvg';

interface CompanionSanctuaryViewProps {
  state: AppState;
  activeStudentId?: string;
  onSelectPartner: (companionId: string) => void;
  onBuyOrEquipItem: (item: ShopItem) => void;
  onHatchEgg: () => CompanionOwned | null;
  onWarmEggBonus: () => void;
}

const HABITAT_THEMES: Record<string, { label: string; bg: string }> = {
  'hab-meadow': {
    label: 'Đồi Cỏ Nắng Sớm',
    bg: 'bg-gradient-to-b from-sky-100 via-emerald-50 to-emerald-100/80 dark:from-sky-950/60 dark:via-slate-900 dark:to-emerald-950/50',
  },
  'hab-library': {
    label: 'Thư Viện Cổ Điển',
    bg: 'bg-gradient-to-b from-amber-100/80 via-orange-50 to-stone-100 dark:from-amber-950/50 dark:via-slate-900 dark:to-stone-950',
  },
  'hab-starlight': {
    label: 'Đài Thiên Văn Đêm',
    bg: 'bg-gradient-to-b from-indigo-950 via-slate-900 to-blue-950 text-white',
  },
};

export function CompanionSanctuaryView({
  state,
  activeStudentId,
  onSelectPartner,
  onBuyOrEquipItem,
  onHatchEgg,
  onWarmEggBonus,
}: CompanionSanctuaryViewProps) {
  const [subTab, setSubTab] = useState<'sanctuary' | 'shop' | 'league'>('sanctuary');
  const [petBounce, setPetBounce] = useState(false);
  const [heartCount, setHeartCount] = useState(0);
  const [hatchedSpirit, setHatchedSpirit] = useState<CompanionOwned | null>(null);

  const currentStudentId = activeStudentId || 'stu-me';
  const partner = state.companions.find((c) => c.isPartner) || state.companions[0];
  const stats = partner ? getCompanionStats(partner.xp) : getCompanionStats(0);
  const catalog = partner ? COMPANION_CATALOG[partner.species] : COMPANION_CATALOG.hoalan;
  const habitat = HABITAT_THEMES[state.equippedHabitat] || HABITAT_THEMES['hab-meadow'];

  const handlePet = () => {
    sfx.pop();
    setPetBounce(true);
    setHeartCount((h) => h + 1);
    window.setTimeout(() => setPetBounce(false), 450);
  };

  const handleHatch = () => {
    const created = onHatchEgg();
    if (created) {
      sfx.hatch();
      setHatchedSpirit(created);
    }
  };

  const leagueList = [...state.students]
    .map((s) => (s.id === currentStudentId ? { ...s, weeklyXp: state.totalXp, streak: state.streakDays } : s))
    .sort((a, b) => b.weeklyXp - a.weeklyXp);

  return (
    <div className="space-y-6">
      {/* Header & Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Điểm nhấn độc bản · Linh thú Dân gian Việt Nam
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
            Vườn Linh Thú, Cửa Hàng & Giải Đấu Tuần
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono-num inline-flex items-center gap-1.5 text-sm font-extrabold text-amber-600 dark:text-amber-400">
            <Coins className="h-4 w-4" />
            {state.coins} xu
          </span>
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
            {[
              { id: 'sanctuary', label: 'Vườn linh thú' },
              { id: 'shop', label: 'Cửa hàng' },
              { id: 'league', label: 'Bảng xếp hạng' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as 'sanctuary' | 'shop' | 'league')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                  subTab === t.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {subTab === 'sanctuary' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Interactive Companion Stage */}
          <div className="space-y-5 lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#161B22]">
              <div className={`relative flex flex-col items-center justify-center px-6 py-10 ${habitat.bg}`}>
                <p className="absolute top-4 left-5 text-xs font-bold opacity-80">
                  Bối cảnh: {habitat.label}
                </p>
                {heartCount > 0 && (
                  <p className="absolute top-4 right-5 inline-flex items-center gap-1 text-xs font-bold text-rose-500">
                    <Heart className="h-3.5 w-3.5 fill-current" />
                    +{heartCount} thân thiện
                  </p>
                )}

                <button
                  type="button"
                  onClick={handlePet}
                  aria-label="Vuốt ve linh thú đồng hành"
                  className={`cursor-pointer transition-transform duration-300 ${
                    petBounce ? 'scale-110 -translate-y-2' : 'hover:scale-105'
                  }`}
                >
                  {partner && (
                    <CompanionSvg
                      species={partner.species}
                      stage={stats.stage}
                      accessory={state.equippedAccessory}
                      shiny={partner.shiny}
                      size={180}
                      className="animate-float-slow"
                    />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handlePet}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-white/90 px-4 py-2 text-xs font-extrabold text-slate-900 shadow-xs transition hover:bg-white dark:bg-slate-900/90 dark:text-white"
                >
                  <Heart className="h-3.5 w-3.5 text-rose-500" />
                  Vuốt ve {partner?.nickname || catalog.name}
                </button>
              </div>

              <div className="p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                      {partner?.nickname || catalog.name}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {catalog.element} · {catalog.stages[stats.stage - 1]} · {catalog.trait}
                    </p>
                  </div>
                  <span className="font-mono-num text-sm font-extrabold text-blue-600 dark:text-blue-400">
                    Cấp {stats.level} ({partner?.xp || 0} XP)
                  </span>
                </div>

                {/* Evolution Stages Roadmap */}
                <div className="mt-5 grid grid-cols-3 gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                  {([1, 2, 3] as const).map((st) => {
                    const reached = stats.stage >= st;
                    return (
                      <div
                        key={st}
                        className={`rounded-xl border p-3 text-center ${
                          reached
                            ? 'border-blue-200 bg-blue-50/50 dark:border-blue-900 dark:bg-blue-950/30'
                            : 'border-slate-200 opacity-60 dark:border-slate-800'
                        }`}
                      >
                        <p className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                          Bậc {st} {st === 1 ? '(Cấp 1)' : st === 2 ? '(Cấp 3)' : '(Cấp 6)'}
                        </p>
                        <p className="mt-0.5 text-xs font-extrabold text-slate-900 dark:text-white">
                          {catalog.stages[st - 1]}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Egg Incubator + Collection */}
          <div className="space-y-5 lg:col-span-5">
            {/* XP Egg Incubator */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Lò Ấp Trứng XP
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Mỗi bài kiểm tra, bài học và lượt phát âm đều cộng XP sưởi ấm trứng
                  </p>
                </div>
                <Sparkles className="h-4 w-4 text-amber-500" />
              </div>

              {state.activeEgg ? (
                <div className="mt-4 flex items-center gap-4">
                  <EggSvg tier={state.activeEgg.tier} ready={state.activeEgg.status === 'ready'} size={76} />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-slate-800 dark:text-slate-200">
                        Trứng hạng {state.activeEgg.tier === 'gold' ? 'Vàng' : state.activeEgg.tier === 'silver' ? 'Bạc' : 'Đồng'}
                      </span>
                      <span className="font-mono-num text-blue-600 dark:text-blue-400">
                        {state.activeEgg.progressXp}/{state.activeEgg.needXp} XP
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-amber-500 transition-all"
                        style={{
                          width: `${Math.min(100, Math.round((state.activeEgg.progressXp / state.activeEgg.needXp) * 100))}%`,
                        }}
                      />
                    </div>
                    {state.activeEgg.status === 'ready' ? (
                      <button
                        type="button"
                        onClick={handleHatch}
                        className="w-full rounded-xl bg-amber-500 py-2 text-xs font-extrabold text-white hover:bg-amber-600"
                      >
                        Ấp nở linh thú mới ngay!
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          sfx.pop();
                          onWarmEggBonus();
                        }}
                        className="text-xs font-bold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        Ủ ấm nhanh (+25 XP từ điểm chăm chỉ)
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                  Lò ấp đang trống. Hãy ghé Cửa hàng để mua thêm trứng linh thú mới!
                </div>
              )}
            </div>

            {/* Owned Spirits Collection */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Bộ sưu tập của bạn ({state.companions.length})
              </h2>
              <div className="mt-4 space-y-2.5">
                {state.companions.map((comp) => {
                  const st = getCompanionStats(comp.xp);
                  const meta = COMPANION_CATALOG[comp.species];
                  return (
                    <div
                      key={comp.id}
                      className={`flex items-center justify-between rounded-xl border p-3 ${
                        comp.isPartner
                          ? 'border-blue-600 bg-blue-50/50 dark:border-blue-500 dark:bg-blue-950/30'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <CompanionSvg species={comp.species} stage={st.stage} shiny={comp.shiny} size={52} />
                        <div>
                          <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                            {comp.nickname} {comp.shiny ? '✦' : ''}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {meta.element} · Cấp <span className="font-mono-num">{st.level}</span>
                          </p>
                        </div>
                      </div>
                      {comp.isPartner ? (
                        <span className="text-xs font-bold text-blue-600 dark:text-blue-400">Đang đồng hành</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            sfx.pop();
                            onSelectPartner(comp.id);
                          }}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Chọn
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'shop' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SHOP_ITEMS.map((item) => {
            const owned =
              (item.category === 'accessory' || item.category === 'habitat') &&
              state.ownedShopIds.includes(item.id);
            const equipped =
              state.equippedAccessory === item.id || state.equippedHabitat === item.id;
            const canAfford = state.coins >= item.price;

            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#161B22]"
              >
                <div>
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <span>
                      {item.category === 'accessory'
                        ? 'Phụ kiện linh thú'
                        : item.category === 'habitat'
                          ? 'Bối cảnh vườn'
                          : item.category === 'egg'
                            ? 'Trứng ấp linh thú'
                            : 'Vật phẩm bảo vệ'}
                    </span>
                    <span className="font-mono-num font-extrabold text-amber-600 dark:text-amber-400">
                      {item.price} xu
                    </span>
                  </div>
                  <h3 className="mt-2 text-base font-extrabold text-slate-900 dark:text-white">
                    {item.name}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.description}
                  </p>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                  {equipped ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      <Check className="h-4 w-4" />
                      Đang trang bị
                    </span>
                  ) : owned ? (
                    <button
                      type="button"
                      onClick={() => {
                        sfx.pop();
                        onBuyOrEquipItem(item);
                      }}
                      className="w-full rounded-xl border border-blue-600 py-2 text-xs font-bold text-blue-600 hover:bg-blue-50 dark:border-blue-400 dark:text-blue-400 dark:hover:bg-blue-950/50"
                    >
                      Trang bị ngay
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => {
                        sfx.correct();
                        onBuyOrEquipItem(item);
                      }}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ShoppingBag className="h-3.5 w-3.5" />
                      Mua ({item.price} xu)
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {subTab === 'league' && (
        <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#161B22]">
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-amber-500" />
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Giải Đấu Thi Đua Tuần · Khối 10
              </h2>
            </div>
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              Top 3 nhận thưởng +80 xu cuối tuần
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {leagueList.map((stu, idx) => {
              const isMe = stu.id === currentStudentId;
              return (
                <div
                  key={stu.id}
                  className={`flex items-center justify-between px-6 py-4 ${
                    isMe ? 'bg-blue-50/50 dark:bg-blue-950/25' : ''
                  }`}
                >
                  <div className="flex items-center gap-4">
                    <span
                      className={`font-mono-num w-6 text-sm font-extrabold ${
                        idx === 0
                          ? 'text-amber-500'
                          : idx === 1
                            ? 'text-slate-500'
                            : idx === 2
                              ? 'text-orange-600'
                              : 'text-slate-400'
                      }`}
                    >
                      #{idx + 1}
                    </span>
                    <CompanionSvg
                      species={stu.companionSpecies}
                      stage={Math.min(3, Math.max(1, stu.companionStage)) as 1 | 2 | 3}
                      size={44}
                    />
                    <div>
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {stu.name} {isMe ? '(Bạn)' : ''}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Chuỗi <span className="font-mono-num font-bold">{stu.streak}</span> ngày · Trung bình{' '}
                        <span className="font-mono-num font-bold">{stu.avgScore}</span> điểm
                      </p>
                    </div>
                  </div>
                  <span className="font-mono-num text-base font-extrabold text-blue-600 dark:text-blue-400">
                    {stu.weeklyXp} XP
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Hatched Reveal Modal */}
      {hatchedSpirit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Linh thú mới chào đời"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-2xl dark:border-slate-700 dark:bg-[#161B22]">
            <div className="flex justify-end">
              <button
                type="button"
                aria-label="Đóng thông báo nở trứng"
                onClick={() => setHatchedSpirit(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              Trứng đã nở thành công!
            </p>
            <h3 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
              Chào đón {hatchedSpirit.nickname}!
            </h3>
            <div className="my-5 flex justify-center">
              <CompanionSvg
                species={hatchedSpirit.species}
                stage={1}
                shiny={hatchedSpirit.shiny}
                size={160}
                className="animate-float-slow"
              />
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {COMPANION_CATALOG[hatchedSpirit.species].trait}
              {hatchedSpirit.shiny ? ' · Biến thể Ánh Kim cực hiếm!' : ''}
            </p>
            <button
              type="button"
              onClick={() => setHatchedSpirit(null)}
              className="mt-6 w-full rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
            >
              Đưa vào bộ sưu tập
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
