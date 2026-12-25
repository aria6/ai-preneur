import {
  BD_COST_GROUP_LABELS,
  BD_COST_GROUPS,
  BD_UNIT_LABEL_MAX,
  type BdCost,
  type BdMarketContent,
  type BdModelContent,
  type BdPlanContent,
  type BdSale,
  type BdWay,
} from '@ai-preneur/shared';

import { TextAreaField, TextField } from '../../components/ui/fields';
import { NumberInput, numberText, rupiah } from './bd-ui';
import { ItemList } from './item-list';

/** Label above a number box, styled like TextField's label so fields line up. */
const Small = ({ children }: { children: React.ReactNode }) => (
  <span className="mb-1.5 block text-sm font-medium text-slate-700">{children}</span>
);

const toLines = (items: readonly string[]) => items.join('\n');
const fromLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

// ---- 1. Ways to run it -----------------------------------------------------------------

const newCost = (group: BdCost['group']): BdCost => ({
  group,
  name: '',
  qty: 1,
  unit: '',
  price: 0,
  owned: false,
  note: '',
  source: 'owner',
  sourceUrl: null,
});

const newWay = (): BdWay => ({
  ref: '',
  name: '',
  description: '',
  fromOwner: true,
  steps: [],
  cycleLabel: '1x produksi',
  cycleDays: 30,
  output: 1,
  outputNote: '',
  costs: [newCost('cycle')],
});

function CostList({
  way,
  group,
  onChange,
}: {
  way: BdWay;
  group: BdCost['group'];
  onChange: (costs: BdCost[]) => void;
}) {
  const others = way.costs.filter((cost) => cost.group !== group);
  return (
    <ItemList
      label={BD_COST_GROUP_LABELS[group]}
      items={way.costs.filter((cost) => cost.group === group)}
      onChange={(next) => onChange([...others, ...next])}
      create={() => newCost(group)}
      title={(cost) => cost.name}
      subtitle={(cost) =>
        cost.owned
          ? 'Tanpa biaya'
          : `${numberText(cost.qty)} ${cost.unit} × ${rupiah(cost.price)} = ${rupiah(cost.qty * cost.price)}`
      }
      fields={(cost, setCost) => (
        <>
          <TextField
            label="Kebutuhan"
            value={cost.name}
            onChange={(e) => setCost({ name: e.target.value })}
          />
          <div className="grid items-end gap-2 sm:grid-cols-3">
            <label>
              <Small>Jumlah</Small>
              <NumberInput
                label="Jumlah"
                decimals
                value={cost.qty}
                onChange={(qty) => setCost({ qty })}
              />
            </label>
            <TextField
              label="Satuan"
              value={cost.unit}
              onChange={(e) => setCost({ unit: e.target.value })}
            />
            <label>
              <Small>Harga satuan</Small>
              {/* An edited price becomes the owner's own number. */}
              <NumberInput
                label="Harga satuan"
                prefix="Rp"
                value={cost.price}
                onChange={(price) => setCost({ price, source: 'owner', sourceUrl: null })}
              />
            </label>
          </div>
          <TextField
            label="Catatan"
            value={cost.note}
            onChange={(e) => setCost({ note: e.target.value })}
          />
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={cost.owned}
              onChange={(e) => setCost({ owned: e.target.checked })}
            />
            Tanpa biaya (sudah punya atau dikerjakan sendiri)
          </label>
        </>
      )}
      addLabel="Tambah biaya"
      itemName="biaya"
      max={40 - others.length}
    />
  );
}

export function PlanEditor({
  value,
  onChange,
}: {
  value: BdPlanContent;
  onChange: (next: BdPlanContent) => void;
}) {
  const unit = value.unitLabel.trim() || 'unit';
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
        <TextField
          label="Satuan jual"
          hint="Singkat, mis. kg, paket"
          maxLength={BD_UNIT_LABEL_MAX}
          value={value.unitLabel}
          onChange={(e) => onChange({ ...value, unitLabel: e.target.value })}
        />
        <TextField
          label="Keterangan satuan"
          hint="Mis. gamis dewasa, 1 ukuran"
          value={value.unitNote}
          onChange={(e) => onChange({ ...value, unitNote: e.target.value })}
        />
      </div>
      <ItemList
        label="Cara jalan"
        items={value.ways}
        onChange={(ways) => onChange({ ...value, ways })}
        create={newWay}
        title={(way) => way.name}
        subtitle={(way) => `${way.cycleLabel} · ${numberText(way.output)} ${unit}`}
        fields={(way, setWay) => (
          <>
            <TextField
              label="Nama cara"
              value={way.name}
              onChange={(e) => setWay({ name: e.target.value })}
            />
            <TextAreaField
              label="Penjelasan"
              rows={2}
              value={way.description}
              onChange={(e) => setWay({ description: e.target.value })}
            />
            <div className="grid items-end gap-2 sm:grid-cols-3">
              <TextField
                label="Satu putaran"
                placeholder="1x produksi"
                value={way.cycleLabel}
                onChange={(e) => setWay({ cycleLabel: e.target.value })}
              />
              <label>
                <Small>Hasil satu putaran</Small>
                <NumberInput
                  label="Hasil satu putaran"
                  decimals
                  suffix={unit}
                  value={way.output}
                  onChange={(output) => setWay({ output })}
                />
              </label>
              <label>
                <Small>Lama sampai uang kembali</Small>
                <NumberInput
                  label="Lama sampai uang kembali"
                  suffix="hari"
                  value={way.cycleDays}
                  onChange={(cycleDays) => setWay({ cycleDays })}
                />
              </label>
            </div>
            <TextField
              label="Hitungan hasil"
              value={way.outputNote}
              onChange={(e) => setWay({ outputNote: e.target.value })}
            />
            <TextAreaField
              label="Langkah"
              hint="Satu baris = satu langkah"
              rows={4}
              defaultValue={toLines(way.steps)}
              onChange={(e) => setWay({ steps: fromLines(e.target.value) })}
            />
            {BD_COST_GROUPS.map((group) => (
              <CostList
                key={group}
                way={way}
                group={group}
                onChange={(costs) => setWay({ costs })}
              />
            ))}
          </>
        )}
        addLabel="Tambah cara"
        itemName="cara"
        min={1}
        max={4}
      />
    </div>
  );
}

// ---- 2. Market -------------------------------------------------------------------------

const newSale = (): BdSale => ({
  ref: '',
  name: '',
  price: 0,
  feePct: 0,
  feePerUnit: 0,
  feeNote: '',
  note: '',
  source: 'owner',
  sourceUrl: null,
});

export function MarketEditor({
  value,
  onChange,
}: {
  value: BdMarketContent;
  onChange: (next: BdMarketContent) => void;
}) {
  return (
    <div className="space-y-5">
      <ItemList
        label="Cara jual"
        items={value.sales}
        onChange={(sales) => onChange({ ...value, sales })}
        create={newSale}
        title={(sale) => sale.name}
        subtitle={(sale) => `${rupiah(sale.price)} · potongan ${numberText(sale.feePct)}%`}
        fields={(sale, setSale) => {
          // An edited number becomes the owner's own.
          const setNumber = (patch: Partial<BdSale>) =>
            setSale({ ...patch, source: 'owner', sourceUrl: null });
          return (
            <>
              <TextField
                label="Nama cara jual"
                placeholder="Mis. langsung lewat WhatsApp"
                value={sale.name}
                onChange={(e) => setSale({ name: e.target.value })}
              />
              <div className="grid items-end gap-2 sm:grid-cols-3">
                <label>
                  <Small>Harga jual</Small>
                  <NumberInput
                    label="Harga jual"
                    prefix="Rp"
                    value={sale.price}
                    onChange={(price) => setNumber({ price })}
                  />
                </label>
                <label>
                  <Small>Potongan</Small>
                  <NumberInput
                    label="Potongan persen"
                    decimals
                    suffix="%"
                    value={sale.feePct}
                    onChange={(n) => setNumber({ feePct: Math.min(95, n) })}
                  />
                </label>
                <label>
                  <Small>Biaya tetap per unit</Small>
                  <NumberInput
                    label="Biaya tetap per unit"
                    prefix="Rp"
                    value={sale.feePerUnit}
                    onChange={(feePerUnit) => setNumber({ feePerUnit })}
                  />
                </label>
              </div>
              <TextField
                label="Rincian potongan"
                value={sale.feeNote}
                onChange={(e) => setSale({ feeNote: e.target.value })}
              />
              <TextAreaField
                label="Siapa yang beli dan kenapa"
                rows={2}
                value={sale.note}
                onChange={(e) => setSale({ note: e.target.value })}
              />
            </>
          );
        }}
        addLabel="Tambah cara jual"
        itemName="cara jual"
        min={1}
        max={5}
      />
      <ItemList
        label="Harga pesaing"
        items={value.competitors}
        onChange={(competitors) => onChange({ ...value, competitors })}
        create={() => ({ name: '', price: 0, sold: '', note: '', url: null })}
        title={(c) => c.name}
        subtitle={(c) => [rupiah(c.price), c.sold].filter(Boolean).join(' · ')}
        fields={(c, setItem) => (
          <>
            <TextField
              label="Nama"
              value={c.name}
              onChange={(e) => setItem({ name: e.target.value })}
            />
            <div className="grid items-end gap-2 sm:grid-cols-2">
              <label>
                <Small>Harga</Small>
                <NumberInput
                  label="Harga pesaing"
                  prefix="Rp"
                  value={c.price}
                  onChange={(price) => setItem({ price })}
                />
              </label>
              <TextField
                label="Terjual"
                placeholder="Mis. 250+ terjual"
                value={c.sold}
                onChange={(e) => setItem({ sold: e.target.value })}
              />
            </div>
          </>
        )}
        addLabel="Tambah pesaing"
        itemName="pesaing"
        max={12}
      />
    </div>
  );
}

// ---- 3. Model ---------------------------------------------------------------------------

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
            defaultValue={toLines(value[key])}
            onChange={(e) => set({ [key]: fromLines(e.target.value) })}
          />
        ))}
      </div>
    </div>
  );
}
