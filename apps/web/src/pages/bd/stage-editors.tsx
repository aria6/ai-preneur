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
  type BdCapitalContent,
  type BdCapitalItem,
  type BdModelContent,
  type BdPricingContent,
  type BdPricingProduct,
  type BdProjectionContent,
} from '@ai-preneur/shared';

import { Button } from '../../components/ui/Button';
import { SelectField, TextAreaField, TextField } from '../../components/ui/fields';
import { Icon } from '../../components/ui/Icon';
import { cn } from '../../lib/cn';
import { NumberInput, SCENARIO_COLORS } from './bd-ui';

/** One item per line ↔ string[]. */
const toLines = (items: readonly string[]) => items.join('\n');
const fromLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

/** Bare text box for table-like rows (the row says what it is; aria-label names it). */
const PlainInput = ({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input
    {...props}
    className={cn(
      'h-9 min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 text-sm focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none',
      className,
    )}
  />
);

const Small = ({ children }: { children: React.ReactNode }) => (
  <span className="mb-1 block text-xs font-medium text-slate-600">{children}</span>
);

// ---- 1. Model ---------------------------------------------------------------------------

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
    <div className="space-y-4">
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
      <div className="space-y-2">
        <Small>Siapa yang membayar</Small>
        {value.customers.map((c, i) => (
          <div key={i} className="flex gap-2">
            <PlainInput
              aria-label="Kelompok pembeli"
              className="w-1/3"
              value={c.segment}
              onChange={(e) =>
                set({
                  customers: value.customers.map((x, j) =>
                    j === i ? { ...x, segment: e.target.value } : x,
                  ),
                })
              }
            />
            <PlainInput
              aria-label="Penjelasan"
              className="flex-1"
              value={c.description}
              onChange={(e) =>
                set({
                  customers: value.customers.map((x, j) =>
                    j === i ? { ...x, description: e.target.value } : x,
                  ),
                })
              }
            />
            <Button
              variant="dangerGhost"
              size="icon"
              aria-label="Hapus pembeli"
              disabled={value.customers.length <= 1}
              onClick={() => set({ customers: value.customers.filter((_, j) => j !== i) })}
            >
              <Icon name="trash" className="size-4" />
            </Button>
          </div>
        ))}
        <Button
          variant="ghost"
          size="sm"
          disabled={value.customers.length >= 6}
          onClick={() => set({ customers: [...value.customers, { segment: '', description: '' }] })}
        >
          <Icon name="plus" className="size-4" /> Tambah pembeli
        </Button>
      </div>
      <div className="space-y-2">
        <Small>Produk / paket</Small>
        {value.offers.map((o, i) => (
          <div key={i} className="flex gap-2">
            <PlainInput
              aria-label="Nama produk"
              className="w-1/3"
              value={o.name}
              onChange={(e) =>
                set({
                  offers: value.offers.map((x, j) =>
                    j === i ? { ...x, name: e.target.value } : x,
                  ),
                })
              }
            />
            <PlainInput
              aria-label="Unit jual"
              className="w-28"
              value={o.unit}
              placeholder="per kg"
              onChange={(e) =>
                set({
                  offers: value.offers.map((x, j) =>
                    j === i ? { ...x, unit: e.target.value } : x,
                  ),
                })
              }
            />
            <PlainInput
              aria-label="Penjelasan"
              className="flex-1"
              value={o.description}
              onChange={(e) =>
                set({
                  offers: value.offers.map((x, j) =>
                    j === i ? { ...x, description: e.target.value } : x,
                  ),
                })
              }
            />
            <Button
              variant="dangerGhost"
              size="icon"
              aria-label="Hapus produk"
              disabled={value.offers.length <= 1}
              onClick={() => set({ offers: value.offers.filter((_, j) => j !== i) })}
            >
              <Icon name="trash" className="size-4" />
            </Button>
          </div>
        ))}
        <Button
          variant="ghost"
          size="sm"
          disabled={value.offers.length >= 8}
          onClick={() =>
            set({ offers: [...value.offers, { name: '', description: '', unit: '' }] })
          }
        >
          <Icon name="plus" className="size-4" /> Tambah produk
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {(
          [
            ['channels', 'Saluran jual'],
            ['revenueStreams', 'Sumber pendapatan'],
            ['partners', 'Mitra yang dibutuhkan'],
            ['keyActivities', 'Kegiatan utama'],
            ['keyResources', 'Sumber daya utama'],
            ['customerRelationships', 'Hubungan dengan pembeli'],
            ['keyRisks', 'Risiko utama'],
            ['assumptions', 'Asumsi'],
          ] as const
        ).map(([key, label]) => (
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

export function CapitalEditor({
  value,
  onChange,
}: {
  value: BdCapitalContent;
  onChange: (next: BdCapitalContent) => void;
}) {
  const setItem = (index: number, patch: Partial<BdCapitalItem>) =>
    onChange({
      ...value,
      // An edited price becomes the owner's own number.
      items: value.items.map((item, i) =>
        i === index
          ? {
              ...item,
              ...patch,
              ...('minimalPrice' in patch || 'idealPrice' in patch
                ? { source: 'owner' as const }
                : {}),
            }
          : item,
      ),
    });
  return (
    <div className="space-y-5">
      <p className="text-xs text-slate-500">
        Isi jumlah 0 untuk kebutuhan yang tidak ada di versi itu. Harga yang anda ubah ditandai
        “Input anda”. Centang “Sudah punya” agar tidak ikut dihitung.
      </p>
      {BD_CAPITAL_GROUPS.map((group) => (
        <div key={group} className="space-y-2">
          <Small>{BD_CAPITAL_GROUP_LABELS[group]}</Small>
          {value.items.map((item, index) =>
            item.group !== group ? null : (
              <div key={index} className="space-y-2 rounded-lg border border-slate-200 p-2.5">
                <div className="flex gap-2">
                  <PlainInput
                    aria-label="Nama kebutuhan"
                    className="flex-1"
                    value={item.name}
                    onChange={(e) => setItem(index, { name: e.target.value })}
                  />
                  <PlainInput
                    aria-label="Satuan"
                    className="w-24"
                    value={item.unit}
                    onChange={(e) => setItem(index, { unit: e.target.value })}
                  />
                  <Button
                    variant="dangerGhost"
                    size="icon"
                    aria-label="Hapus kebutuhan"
                    disabled={value.items.length <= 1}
                    onClick={() =>
                      onChange({ ...value, items: value.items.filter((_, i) => i !== index) })
                    }
                  >
                    <Icon name="trash" className="size-4" />
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <label>
                    <Small>Jumlah (minimal)</Small>
                    <NumberInput
                      label="Jumlah minimal"
                      decimals
                      value={item.minimalQty}
                      onChange={(n) => setItem(index, { minimalQty: n })}
                    />
                  </label>
                  <label>
                    <Small>Harga satuan (minimal)</Small>
                    <NumberInput
                      label="Harga minimal"
                      prefix="Rp"
                      value={item.minimalPrice}
                      onChange={(n) => setItem(index, { minimalPrice: n })}
                    />
                  </label>
                  <label>
                    <Small>Jumlah (ideal)</Small>
                    <NumberInput
                      label="Jumlah ideal"
                      decimals
                      value={item.idealQty}
                      onChange={(n) => setItem(index, { idealQty: n })}
                    />
                  </label>
                  <label>
                    <Small>Harga satuan (ideal)</Small>
                    <NumberInput
                      label="Harga ideal"
                      prefix="Rp"
                      value={item.idealPrice}
                      onChange={(n) => setItem(index, { idealPrice: n })}
                    />
                  </label>
                </div>
                <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={item.owned}
                    onChange={(e) => setItem(index, { owned: e.target.checked })}
                  />
                  Sudah punya (tidak dihitung)
                </label>
              </div>
            ),
          )}
          <Button
            variant="ghost"
            size="sm"
            disabled={value.items.length >= 60}
            onClick={() => onChange({ ...value, items: [...value.items, newItem(group)] })}
          >
            <Icon name="plus" className="size-4" /> Tambah
          </Button>
        </div>
      ))}
    </div>
  );
}

// ---- 3. Pricing -------------------------------------------------------------------------

export function PricingEditor({
  value,
  onChange,
}: {
  value: BdPricingContent;
  onChange: (next: BdPricingContent) => void;
}) {
  const setProduct = (index: number, patch: Partial<BdPricingProduct>) =>
    onChange({
      ...value,
      products: value.products.map((p, i) => (i === index ? { ...p, ...patch } : p)),
    });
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
      {value.products.map((product, index) => (
        <div
          key={product.ref || index}
          className="space-y-3 rounded-lg border border-slate-200 p-3"
        >
          <div className="flex gap-2">
            <PlainInput
              aria-label="Nama produk"
              className="flex-1"
              value={product.name}
              onChange={(e) => setProduct(index, { name: e.target.value })}
            />
            <PlainInput
              aria-label="Satuan"
              className="w-24"
              value={product.unit}
              onChange={(e) => setProduct(index, { unit: e.target.value })}
            />
            <label className="w-32">
              <NumberInput
                label="Porsi penjualan"
                decimals
                suffix="%"
                value={product.salesShare}
                onChange={(n) => setProduct(index, { salesShare: Math.min(100, n) })}
              />
            </label>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {BD_TIERS.map((tier) => (
              <label key={tier}>
                <Small>
                  <input
                    type="radio"
                    name={`tier-${index}`}
                    className="mr-1.5 align-middle"
                    checked={product.chosenTier === tier}
                    onChange={() => setProduct(index, { chosenTier: tier })}
                  />
                  {BD_TIER_LABELS[tier]}
                  {product.chosenTier === tier && ' (dipakai)'}
                </Small>
                <NumberInput
                  label={`Harga ${BD_TIER_LABELS[tier]}`}
                  prefix="Rp"
                  value={product.prices[tier]}
                  onChange={(n) => setProduct(index, { prices: { ...product.prices, [tier]: n } })}
                />
              </label>
            ))}
          </div>
          <div className="space-y-1.5">
            <Small>Rincian HPP per unit</Small>
            {product.costItems.map((cost, c) => (
              <div key={c} className="flex gap-2">
                <PlainInput
                  aria-label="Komponen HPP"
                  className="flex-1"
                  value={cost.name}
                  onChange={(e) =>
                    setProduct(index, {
                      costItems: product.costItems.map((x, j) =>
                        j === c ? { ...x, name: e.target.value } : x,
                      ),
                    })
                  }
                />
                <NumberInput
                  label="Biaya komponen"
                  prefix="Rp"
                  className="w-40"
                  value={cost.amount}
                  onChange={(n) =>
                    setProduct(index, {
                      costItems: product.costItems.map((x, j) =>
                        j === c ? { ...x, amount: n } : x,
                      ),
                    })
                  }
                />
                <Button
                  variant="dangerGhost"
                  size="icon"
                  aria-label="Hapus komponen"
                  disabled={product.costItems.length <= 1}
                  onClick={() =>
                    setProduct(index, { costItems: product.costItems.filter((_, j) => j !== c) })
                  }
                >
                  <Icon name="trash" className="size-4" />
                </Button>
              </div>
            ))}
            <Button
              variant="ghost"
              size="sm"
              disabled={product.costItems.length >= 15}
              onClick={() =>
                setProduct(index, { costItems: [...product.costItems, { name: '', amount: 0 }] })
              }
            >
              <Icon name="plus" className="size-4" /> Tambah komponen
            </Button>
          </div>
        </div>
      ))}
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
  return (
    <div className="space-y-4">
      <TextField
        label="Satuan terjual"
        hint="Mis. kg, paket, pesanan"
        value={value.unitLabel}
        onChange={(e) => onChange({ ...value, unitLabel: e.target.value })}
      />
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
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <label>
                <Small>Terjual bulan pertama</Small>
                <NumberInput
                  label="Terjual bulan pertama"
                  decimals
                  suffix={value.unitLabel}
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
                <Small>Maksimal/bulan (modal Minimal)</Small>
                <NumberInput
                  label="Maksimal per bulan modal Minimal"
                  decimals
                  suffix={value.unitLabel}
                  value={a.maxUnits}
                  onChange={(n) => set({ maxUnits: n })}
                />
              </label>
              <label>
                <Small>Maksimal/bulan (modal Ideal)</Small>
                <NumberInput
                  label="Maksimal per bulan modal Ideal"
                  decimals
                  suffix={value.unitLabel}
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
