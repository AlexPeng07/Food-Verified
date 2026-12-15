import { Mascot, MascotNote, type MascotPose } from '../components/Mascot'
import { FeatureIcon, Icon, StateBadge, type FeatureIconName, type IconName } from '../components/Icons'
import { EmptyArt, EmptyState, ErrorState, type EmptyKind } from '../components/States'
import { Card, Section } from '../components/ui'
import { VerdictBar, NutritionTable, IngredientFlow, AllergenCard } from '../components/domain'
import { demoProducts } from '../lib/seed'
import { evaluateProduct } from '../lib/engine'

/** 组件与素材总览（隐藏路由，仅构建期自检用） */
const POSES: MascotPose[] = [
  'stand',
  'wave',
  'card',
  'write',
  'tea',
  'magnifier',
  'thumb',
  'question',
  'alert',
  'think',
  'sleep',
  'sit',
  'hang',
  'milk',
  'ring',
  'search',
  'cheer',
  'star',
  'idea',
  'scan',
  'point',
]
const FEATURES: FeatureIconName[] = [
  'apple', 'curve', 'molecule', 'calculator', 'human', 'notepad', 'ring', 'pot', 'qbook', 'quote', 'calendar',
  'camera', 'qr', 'translate', 'booklet', 'shop', 'tag', 'pen', 'chart', 'folder', 'chat', 'clock', 'checklist',
  'download', 'upload', 'compare', 'history', 'box', 'wrench', 'user', 'home', 'list', 'spark',
]
const ICONS: IconName[] = [
  'search', 'arrow-right', 'arrow-left', 'chevron-down', 'chevron-right', 'check', 'close', 'plus', 'minus', 'filter',
  'info', 'alert', 'share', 'print', 'upload', 'download', 'copy', 'edit', 'trash', 'star', 'link', 'image', 'refresh',
  'book', 'menu', 'scan', 'eye', 'more', 'heart',
]
const EMPTIES: EmptyKind[] = ['box', 'card', 'board', 'shelf', 'frame', 'broken']

export default function KitPage() {
  const ev = evaluateProduct(demoProducts[0])
  return (
    <div className="stack stack--lg">
      <h1>组件与素材总览</h1>

      <Section title="小据 · 姿态">
        <div className="grid grid--4">
          {POSES.map((p) => (
            <Card key={p} className="stack stack--sm" style={{ alignItems: 'center' }}>
              <Mascot pose={p} size={120} />
              <span className="tiny">{p}</span>
            </Card>
          ))}
          <Card className="stack stack--sm" style={{ alignItems: 'center' }}>
            <Mascot pose="wave" peek size={140} />
            <span className="tiny">peek（探头）</span>
          </Card>
        </div>
      </Section>

      <Section title="小据 · 气泡">
        <div className="grid grid--2">
          <Card>
            <MascotNote pose="magnifier" text="这条我拿不准，缺配料表。" />
          </Card>
          <Card>
            <MascotNote pose="think" align="right" text="数值够了，但还有一条附加条件要核对。" />
          </Card>
        </div>
      </Section>

      <Section title="四态圆点">
        <div className="row" style={{ gap: 16 }}>
          <StateBadge outcome="meets" size={44} />
          <StateBadge outcome="not_meets" size={44} />
          <StateBadge outcome="insufficient_evidence" size={44} />
          <StateBadge outcome="needs_check" size={44} />
          <StateBadge outcome="not_applicable" size={44} />
        </div>
      </Section>

      <Section title="功能图标">
        <div className="grid grid--4">
          {FEATURES.map((f) => (
            <Card key={f} className="stack stack--sm" style={{ alignItems: 'center' }}>
              <FeatureIcon name={f} size={48} />
              <span className="tiny">{f}</span>
            </Card>
          ))}
        </div>
      </Section>

      <Section title="线性图标">
        <div className="row" style={{ gap: 14 }}>
          {ICONS.map((i) => (
            <span key={i} className="stack stack--sm" style={{ alignItems: 'center', width: 64 }}>
              <Icon name={i} size={24} />
              <span className="tiny">{i}</span>
            </span>
          ))}
        </div>
      </Section>

      <Section title="空状态插画">
        <div className="grid grid--2">
          {EMPTIES.map((k) => (
            <Card key={k}>
              <EmptyArt kind={k} />
              <p className="tiny" style={{ textAlign: 'center' }}>{k}</p>
            </Card>
          ))}
        </div>
        <div className="grid grid--2" style={{ marginTop: 16 }}>
          <Card>
            <EmptyState art="shelf" title="还没有核验档案" text="拍一件包装，或者从示例开始。" />
          </Card>
          <Card>
            <ErrorState title="这三张图我们没读清" text="可以重拍，或直接手动录入。" detail="vision provider: not configured" />
          </Card>
        </div>
      </Section>

      <Section title="结论条与条款引注">
        <div className="stack">
          {ev.claims.map((c) => (
            <VerdictBar key={c.claimText} ev={c} defaultOpen />
          ))}
        </div>
      </Section>

      <Section title="营养表 / 配料流 / 致敏">
        <div className="grid grid--2">
          <Card>
            <NutritionTable product={ev.product} evaluation={ev} />
          </Card>
          <Card className="stack">
            <IngredientFlow nodes={ev.ingredients} />
            <AllergenCard hits={ev.allergens} />
          </Card>
        </div>
      </Section>
    </div>
  )
}
