import {
  BD_CAPITAL_GROUP_LABELS,
  BD_CAPITAL_GROUPS,
  BD_PRICING_BASES,
  BD_PRICING_BASIS_LABELS,
  BD_PRICING_MODEL_LABELS,
  BD_PRICING_MODELS,
  BD_SCENARIO_LABELS,
  BD_SCENARIOS,
  BD_TIER_LABELS,
  BD_TIERS,
  BD_UNIT_LABEL_MAX,
  type BdCapitalContent,
  type BdCapitalItem,
  type BdModelContent,
  type BdPricingContent,
  type BdPricingProduct,
  type BdProjectionContent,
  type BdStock,
} from '@ai-preneur/shared';

import { SelectField, TextAreaField, TextField } from '../../components/ui/fields';
import { NumberInput, numberText, rupiah, SCENARIO_COLORS } from './bd-ui';
import { ItemList } from './item-list';

/** Label above a number box, styled like TextField's label so fields line up. */
const Small = ({ children }: { children: React.ReactNode }) => (
  <span className="mb-1.5 block text-sm font-medium text-slate-700">{children}</span>
);

// ---- 1. Model ---------------------------------------------------------------------------

/** Short one-line points: edited as text, one point per line. */
const MODEL_TEXT_LISTS = [
  ['channels', 'Saluran jual'],
  ['revenueStreams', 'Sumber pendapatan'],
  ['partners', 'Mitra yang dibutuhkan'],
  ['keyActivities', 'Kegiatan utama'],
  ['keyResources', 'Sumber daya utama'],
  ['customerRelationships', 'Hubungan dengan pembeli'],
  ['keyRisks', 'Risiko utama'],
  ['assumptions', 'Asumsi'],
] as const;

const toLines = (items: readonly string[]) => items.join('\n');
const fromLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

export function ModelEditor({
  value,
  onChange,
}: {
  value: BdModelContent;
  onChange: (next: BdModelContent) => void;
}) {
  const vp = value.valueProposition;
  const set = (patch: Partial<BdModelContent>) => onChange({ ...value, ...patch });
  const setVp = (patch: Partial<BdModelContent['valueProposition']>) =>
    set({ valueProposition: { ...vp, ...patch } });
  return (
    <div className="space-y-5">
      <TextAreaField
        label="Ringkasan"
        rows={4}
        value={value.summary}
        onChange={(e) => set({ summary: e.target.value })}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextAreaField
          label="Masalah pembeli"
          rows={3}
          value={vp.problem}
          onChange={(e) => setVp({ problem: e.target.value })}
        />
        <TextAreaField
          label="Yang dijual"
          rows={3}
          value={vp.solution}
          onChange={(e) => setVp({ solution: e.target.value })}
        />
        <TextAreaField
          label="Kenapa pembeli memilih ini"
          rows={3}
          value={vp.whyChooseUs}
          onChange={(e) => setVp({ whyChooseUs: e.target.value })}
        />
        <TextAreaField
          label="Alternatif yang dipakai sekarang"
          rows={3}
          value={vp.alternatives}
          onChange={(e) => setVp({ alternatives: e.target.value })}
        />
      </div>
      <ItemList
        label="Siapa yang membayar"
        items={value.customers}
        onChange={(customers) => set({ customers })}
        create={() => ({ segment: '', description: '' })}
        title={(c) => c.segment}
        subtitle={(c) => c.description || null}
        fields={(c, setItem) => (
          <>
            <TextField
              label="Kelompok pembeli"
              value={c.segment}
              onChange={(e) => setItem({ segment: e.target.value })}
            />
            <TextAreaField
              label="Penjelasan"
              rows={2}
              value={c.description}
              onChange={(e) => setItem({ description: e.target.value })}
            />
          </>
        )}
        addLabel="Tambah pembeli"
        itemName="pembeli"
        min={1}
        max={6}
      />
      <ItemList
        label="Produk / paket"
        items={value.offers}
        onChange={(offers) => set({ offers })}
        create={() => ({ name: '', description: '', unit: '' })}
        title={(o) => o.name}
        subtitle={(o) => [o.unit, o.description].filter(Boolean).join(' · ') || null}
        fields={(o, setItem) => (
          <>
            <div className="grid items-end gap-2 sm:grid-cols-[1fr_10rem]">
              <TextField
                label="Nama produk"
                value={o.name}
                onChange={(e) => setItem({ name: e.target.value })}
              />
              <TextField
                label="Unit jual"
                placeholder="per kg"
                value={o.unit}
                onChange={(e) => setItem({ unit: e.target.value })}
              />
            </div>
            <TextAreaField
              label="Penjelasan"
              rows={2}
              value={o.description}
              onChange={(e) => setItem({ description: e.target.value })}
            />
          </>
        )}
        addLabel="Tambah produk"
        itemName="produk"
        min={1}
        max={8}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        {MODEL_TEXT_LISTS.map(([key, label]) => (
          <TextAreaField
            key={key}
            label={label}
            hint="Satu baris = satu poin"
            rows={4}
            value={toLines(value[key])}
            onChange={(e) => set({ [key]: fromLines(e.target.value) })}
          />
        ))}
      </div>
    </div>
  );
}

// ---- 2. Capital -------------------------------------------------------------------------

const newItem = (group: BdCapitalItem['group']): BdCapitalItem => ({
  ref: '',
  group,
  name: '',
  unit: group === 'monthly' ? 'bulan' : 'unit',
  minimalQty: 1,
  idealQty: 1,
  minimalPrice: 0,
  idealPrice: 0,
  owned: false,
  note: '',
  source: 'owner',
  sourceUrl: null,
});

const versionCost = (qty: number, price: number) => (qty === 0 ? '—' : rupiah(qty * price));

export function CapitalEditor({
  value,
  onChange,
}: {
  value: BdCapitalContent;
  onChange: (next: BdCapitalContent) => void;
}) {
  return (
    <div className="space-y-5">
      <p className="text-xs text-slate-500">
        Isi jumlah 0 untuk kebutuhan yang tidak ada di versi itu (Minimal = mulai sehemat mungkin,
        Menengah = nyaman dan siap tumbuh). Harga yang anda ubah ditandai “Input anda”. Centang
        “Sudah punya” agar tidak ikut dihitung.
      </p>
      {BD_CAPITAL_GROUPS.map((group) => {
        const items = value.items.filter((item) => item.group === group);
        const others = value.items.filter((item) => item.group !== group);
        return (
          <ItemList
            key={group}
            label={BD_CAPITAL_GROUP_LABELS[group]}
            items={items}
            onChange={(next) => onChange({ ...value, items: [...others, ...next] })}
            create={() => newItem(group)}
            title={(item) => item.name}
            subtitle={(item) =>
              item.owned
                ? 'Sudah dimiliki (tidak dihitung)'
                : `Minimal ${versionCost(item.minimalQty, item.minimalPrice)} · Menengah ${versionCost(item.idealQty, item.idealPrice)}`
            }
            fields={(item, setItem) => {
              // An edited price becomes the owner's own number.
              const setPrice = (patch: Partial<BdCapitalItem>) =>
                setItem({ ...patch, source: 'owner' });
              return (
                <>
                  <div className="grid items-end gap-2 sm:grid-cols-[1fr_8rem]">
                    <TextField
                      label="Kebutuhan"
                      value={item.name}
                      onChange={(e) => setItem({ name: e.target.value })}
                    />
                    <TextField
                      label="Satuan"
                      value={item.unit}
                      onChange={(e) => setItem({ unit: e.target.value })}
                    />
                  </div>
                  <div className="grid items-end grid-cols-2 gap-2 sm:grid-cols-4">
                    <label>
                      <Small>Jumlah (minimal)</Small>
                      <NumberInput
                        label="Jumlah minimal"
                        decimals
                        value={item.minimalQty}
                        onChange={(n) => setItem({ minimalQty: n })}
                      />
                    </label>
                    <label>
                      <Small>Harga satuan (minimal)</Small>
                      <NumberInput
                        label="Harga minimal"
                        prefix="Rp"
                        value={item.minimalPrice}
                        onChange={(n) => setPrice({ minimalPrice: n })}
                      />
                    </label>
                    <label>
                      <Small>Jumlah (menengah)</Small>
                      <NumberInput
                        label="Jumlah menengah"
                        decimals
                        value={item.idealQty}
                        onChange={(n) => setItem({ idealQty: n })}
                      />
                    </label>
                    <label>
                      <Small>Harga satuan (menengah)</Small>
                      <NumberInput
                        label="Harga menengah"
                        prefix="Rp"
                        value={item.idealPrice}
                        onChange={(n) => setPrice({ idealPrice: n })}
                      />
                    </label>
                  </div>
                  <TextField
                    label="Catatan"
                    value={item.note}
                    onChange={(e) => setItem({ note: e.target.value })}
                  />
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={item.owned}
                      onChange={(e) => setItem({ owned: e.target.checked })}
                    />
                    Sudah punya (tidak dihitung)
                  </label>
                </>
              );
            }}
            addLabel="Tambah kebutuhan"
            itemName="kebutuhan"
            max={60 - others.length}
          />
        );
      })}
    </div>
  );
}

// ---- 3. Pricing -------------------------------------------------------------------------

const hppOf = (product: BdPricingProduct) =>
  product.costItems.reduce((sum, cost) => sum + cost.amount, 0);

const NEW_STOCK: BdStock = {
  minBatch: 0,
  minBatchIdeal: null,
  preorderPct: 0,
  cashCycleMonths: 1,
};

/** Money tied up in goods before they are sold (part of the working capital). */
function StockEditor({
  stock,
  hasPrepaid,
  onChange,
}: {
  stock: BdStock | null;
  /** At least one HPP component is marked "dibayar sebelum laku". */
  hasPrepaid: boolean;
  onChange: (next: BdStock | null) => void;
}) {
  return (
    <div className="space-y-3 rounded-lg border border-slate-200 p-3">
      <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
        <input
          type="checkbox"
          checked={stock !== null}
          onChange={(e) => onChange(e.target.checked ? NEW_STOCK : null)}
        />
        Barang dibeli atau diproduksi sebelum laku
      </label>
      {stock && (
        <>
          <div className="grid items-end gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <label>
              <Small>Minimum produksi · Minimal</Small>
              <NumberInput
                label="Minimum produksi modal Minimal"
                suffix="unit"
                value={stock.minBatch}
                onChange={(n) => onChange({ ...stock, minBatch: n })}
              />
            </label>
            <label>
              <Small>Minimum produksi · Menengah</Small>
              <NumberInput
                label="Minimum produksi modal Menengah"
                suffix="unit"
                value={stock.minBatchIdeal ?? stock.minBatch}
                onChange={(n) => onChange({ ...stock, minBatchIdeal: n })}
              />
            </label>
            <label>
              <Small>Pre-order dibayar lunas</Small>
              <NumberInput
                label="Porsi pre-order dibayar lunas"
                decimals
                suffix="%"
                value={stock.preorderPct}
                onChange={(n) => onChange({ ...stock, preorderPct: Math.min(100, n) })}
              />
            </label>
            <label>
              <Small>Lama uang kembali</Small>
              <NumberInput
                label="Lama uang kembali"
                decimals
                suffix="bulan"
                value={stock.cashCycleMonths}
                onChange={(n) => onChange({ ...stock, cashCycleMonths: Math.min(6, n) })}
              />
            </label>
          </div>
          <p className="text-xs text-slate-500">
            Minimum produksi = jumlah sekali pesan untuk semua produk dan desain. Lama uang kembali
            = dari membayar produksi sampai uang pembeli anda terima.
          </p>
          {!hasPrepaid && (
            <p className="text-xs text-amber-700">
              Belum ada komponen HPP yang ditandai “Dibayar sebelum laku”, jadi modal stok masih
              terhitung Rp 0. Tandai di rincian HPP tiap produk.
            </p>
          )}
        </>
      )}
    </div>
  );
}

export function PricingEditor({
  value,
  onChange,
}: {
  value: BdPricingContent;
  onChange: (next: BdPricingContent) => void;
}) {
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          label="Model harga"
          value={value.model}
          onChange={(e) =>
            onChange({ ...value, model: e.target.value as BdPricingContent['model'] })
          }
        >
          {BD_PRICING_MODELS.map((m) => (
            <option key={m} value={m}>
              {BD_PRICING_MODEL_LABELS[m]}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Dasar penentuan harga"
          value={value.basis}
          onChange={(e) =>
            onChange({ ...value, basis: e.target.value as BdPricingContent['basis'] })
          }
        >
          {BD_PRICING_BASES.map((b) => (
            <option key={b} value={b}>
              {BD_PRICING_BASIS_LABELS[b]}
            </option>
          ))}
        </SelectField>
      </div>
      <TextAreaField
        label="Alasan sistem harga"
        rows={3}
        value={value.reasoning}
        onChange={(e) => onChange({ ...value, reasoning: e.target.value })}
      />
      <StockEditor
        stock={value.stock}
        hasPrepaid={value.products.some((p) => p.costItems.some((c) => c.prepaid && c.amount > 0))}
        onChange={(stock) => onChange({ ...value, stock })}
      />
      <ItemList
        label="Produk / paket"
        items={value.products}
        onChange={(products) => onChange({ ...value, products })}
        create={(): BdPricingProduct => ({
          ref: '',
          name: '',
          unit: '',
          costItems: [{ name: '', amount: 0, prepaid: false }],
          prices: { hemat: 0, standar: 0, premium: 0 },
          chosenTier: 'standar',
          salesShare: 0,
          competitorPrices: [],
        })}
        title={(p) => p.name}
        subtitle={(p) =>
          `Harga ${BD_TIER_LABELS[p.chosenTier].toLowerCase()} ${rupiah(p.prices[p.chosenTier])} · HPP ${rupiah(hppOf(p))} · ${numberText(p.salesShare)}% penjualan`
        }
        fields={(product, setProduct) => (
          <>
            <div className="grid items-end gap-2 sm:grid-cols-[1fr_8rem_9rem]">
              <TextField
                label="Nama produk"
                value={product.name}
                onChange={(e) => setProduct({ name: e.target.value })}
              />
              <TextField
                label="Satuan"
                value={product.unit}
                onChange={(e) => setProduct({ unit: e.target.value })}
              />
              <label>
                <Small>Porsi penjualan</Small>
                <NumberInput
                  label="Porsi penjualan"
                  decimals
                  suffix="%"
                  value={product.salesShare}
                  onChange={(n) => setProduct({ salesShare: Math.min(100, n) })}
                />
              </label>
            </div>
            <div className="grid items-end gap-2 sm:grid-cols-3">
              {BD_TIERS.map((tier) => (
                <label key={tier}>
                  <Small>
                    <input
                      type="radio"
                      className="mr-1.5 align-middle"
                      checked={product.chosenTier === tier}
                      onChange={() => setProduct({ chosenTier: tier })}
                    />
                    {BD_TIER_LABELS[tier]}
                    {product.chosenTier === tier && ' (dipakai)'}
                  </Small>
                  <NumberInput
                    label={`Harga ${BD_TIER_LABELS[tier]}`}
                    prefix="Rp"
                    value={product.prices[tier]}
                    onChange={(n) => setProduct({ prices: { ...product.prices, [tier]: n } })}
                  />
                </label>
              ))}
            </div>
            <ItemList
              label={`Rincian HPP per unit · ${rupiah(hppOf(product))}`}
              items={product.costItems}
              onChange={(costItems) => setProduct({ costItems })}
              create={() => ({ name: '', amount: 0, prepaid: false })}
              title={(cost) => cost.name}
              subtitle={(cost) =>
                `${rupiah(cost.amount)}${cost.prepaid ? ' · dibayar sebelum laku' : ''}`
              }
              fields={(cost, setCost) => (
                <div className="grid items-end gap-2 sm:grid-cols-[1fr_12rem]">
                  <TextField
                    label="Komponen"
                    value={cost.name}
                    onChange={(e) => setCost({ name: e.target.value })}
                  />
                  <label>
                    <Small>Biaya per unit</Small>
                    <NumberInput
                      label="Biaya per unit"
                      prefix="Rp"
                      value={cost.amount}
                      onChange={(n) => setCost({ amount: n })}
                    />
                  </label>
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={cost.prepaid}
                      onChange={(e) => setCost({ prepaid: e.target.checked })}
                    />
                    Dibayar sebelum laku (bahan, ongkos produksi)
                  </label>
                </div>
              )}
              addLabel="Tambah komponen"
              itemName="komponen"
              min={1}
              max={15}
            />
          </>
        )}
        addLabel="Tambah produk"
        itemName="produk"
        min={1}
        max={8}
      />
    </div>
  );
}

// ---- 4. Projection ----------------------------------------------------------------------

export function ProjectionEditor({
  value,
  onChange,
}: {
  value: BdProjectionContent;
  onChange: (next: BdProjectionContent) => void;
}) {
  const unit = value.unitLabel.trim() || 'unit';
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
        <TextField
          label="Satuan"
          hint="Singkat, mis. kg, paket"
          maxLength={BD_UNIT_LABEL_MAX}
          value={value.unitLabel}
          onChange={(e) => onChange({ ...value, unitLabel: e.target.value })}
        />
        <TextField
          label="Keterangan satuan"
          hint="Mis. bawang putih, benih atau konsumsi"
          value={value.unitNote}
          onChange={(e) => onChange({ ...value, unitNote: e.target.value })}
        />
      </div>
      {BD_SCENARIOS.map((scenario) => {
        const a = value.scenarios[scenario];
        const set = (patch: Partial<typeof a>) =>
          onChange({ ...value, scenarios: { ...value.scenarios, [scenario]: { ...a, ...patch } } });
        return (
          <div key={scenario} className="space-y-2 rounded-lg border border-slate-200 p-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <span
                className="size-2.5 rounded-full"
                style={{ background: SCENARIO_COLORS[scenario] }}
              />
              {BD_SCENARIO_LABELS[scenario]}
            </p>
            <div className="grid items-end gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <label>
                <Small>Terjual bulan ke-1 ({unit})</Small>
                <NumberInput
                  label="Terjual bulan pertama"
                  decimals
                  value={a.startUnits}
                  onChange={(n) => set({ startUnits: n })}
                />
              </label>
              <label>
                <Small>Naik per bulan</Small>
                <NumberInput
                  label="Kenaikan per bulan"
                  decimals
                  allowNegative
                  suffix="%"
                  value={a.growthPct}
                  onChange={(n) => set({ growthPct: Math.max(-50, Math.min(200, n)) })}
                />
              </label>
              <label>
                <Small>Maks/bulan · Minimal ({unit})</Small>
                <NumberInput
                  label="Maksimal per bulan modal Minimal"
                  decimals
                  value={a.maxUnits}
                  onChange={(n) => set({ maxUnits: n })}
                />
              </label>
              <label>
                <Small>Maks/bulan · Menengah ({unit})</Small>
                <NumberInput
                  label="Maksimal per bulan modal Menengah"
                  decimals
                  value={a.maxUnitsIdeal ?? a.maxUnits}
                  onChange={(n) => set({ maxUnitsIdeal: n })}
                />
              </label>
            </div>
            <TextAreaField
              label="Alasan"
              rows={2}
              value={a.reasoning}
              onChange={(e) => set({ reasoning: e.target.value })}
            />
          </div>
        );
      })}
    </div>
  );
}
