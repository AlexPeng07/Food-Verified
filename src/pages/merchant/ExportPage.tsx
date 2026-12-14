import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/m.css'
import { Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { Card, Disclaimer, Notice, PageHead, Section } from '../../components/ui'
import { getBusiness, listProducts, listVersions } from '../../lib/models'
import { downloadJson, exportBackup, importBackup, readKV, listKVKeys, type BackupFile } from '../../lib/store'
import { runSelfCheck } from '../../lib/selfcheck'
import { JUDGE_DATE, RULE_VERSION } from '../../lib/seed'

function toCsv(rows: (string | number)[][]): string {
  return rows
    .map((r) =>
      r
        .map((cell) => {
          const s = String(cell ?? '')
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
        })
        .join(','),
    )
    .join('\r\n')
}

/**
 * 数据导出 /merchant/export —— 备份、产品 CSV、修正清单、报告打印
 */
export default function ExportPage() {
  const business = getBusiness()
  const products = useMemo(() => listProducts(), [])
  const versions = useMemo(() => listVersions(), [])
  const [restored, setRestored] = useState<string>('')
  const fileRef = useRef<HTMLInputElement | null>(null)

  const backupNow = () => {
    const data = exportBackup()
    downloadJson(`food-verified-backup-${new Date().toISOString().slice(0, 10)}.json`, data)
  }

  const exportProductsCsv = () => {
    const rows: (string | number)[][] = [
      ['名称', '规格', '品类', '基准', '能量kcal', '蛋白质g', '脂肪g', '饱和脂肪g', '碳水g', '糖g', '膳食纤维g', '钠mg', '配料表', '声称', '版本', '更新时间', '公示码'],
    ]
    for (const p of products) {
      rows.push([
        p.name,
        p.spec,
        p.category,
        p.basis.type,
        p.nutrition.energyKcal ?? '',
        p.nutrition.protein ?? '',
        p.nutrition.fat ?? '',
        p.nutrition.saturatedFat ?? '',
        p.nutrition.carb ?? '',
        p.nutrition.sugar ?? '',
        p.nutrition.fiber ?? '',
        p.nutrition.sodium ?? '',
        p.ingredientsText,
        p.claims.map((c) => c.text).join('；'),
        p.version,
        p.updatedAt,
        p.public ? '已生成' : '未生成',
      ])
    }
    const blob = new Blob([`\uFEFF${toCsv(rows)}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `products-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const exportFixesCsv = () => {
    const rows: (string | number)[][] = [['产品', '等级', '区域', '标题', '问题', '依据', '建议']]
    for (const p of products) {
      const c = runSelfCheck(p, business)
      for (const f of c.fixes) {
        rows.push([p.name, f.level, f.area, f.title, f.problem, f.basis, f.suggestion])
      }
    }
    const blob = new Blob([`\uFEFF${toCsv(rows)}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `fixes-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const restore = async (file?: File) => {
    if (!file) return
    try {
      const text = await file.text()
      const data = JSON.parse(text) as BackupFile
      const res = importBackup(data, 'merge')
      setRestored(`已合并 ${res.imported} 项本机数据。刷新后生效。`)
    } catch (e) {
      setRestored(e instanceof Error ? `导入失败：${e.message}` : '导入失败：文件格式不对')
    }
  }

  const storageKeys = listKVKeys()
  const shopName = readKV<{ shopName?: string }>('merchant:business', {}).shopName ?? business?.shopName ?? '未填写'

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="数据导出"
        title="把本机的东西带走"
        lead="所有数据只在这台设备上。建议每改几版就导一次备份，换设备时再导回来。"
      />

      <Card className="card--sunken">
        <div className="m-split m-split--even">
          <div className="stack stack--sm">
            <p className="muted">备份文件是一份 JSON，包含身份昵称、产品档案、版本记录与预设问答。不含密钥，也不上传。</p>
            <div className="m-tiles">
              <div className="m-tile">
                <span className="m-tile__k">产品</span>
                <span className="m-tile__v">{products.length}</span>
                <span className="m-tile__n">件</span>
              </div>
              <div className="m-tile">
                <span className="m-tile__k">版本</span>
                <span className="m-tile__v">{versions.length}</span>
                <span className="m-tile__n">条</span>
              </div>
              <div className="m-tile">
                <span className="m-tile__k">本机键</span>
                <span className="m-tile__v">{storageKeys.length}</span>
                <span className="m-tile__n">个数据项</span>
              </div>
            </div>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Mascot pose="card" size={96} />
          </div>
        </div>
      </Card>

      <Section title="导出" sub="三种格式，按需要选">
        <div className="stack stack--sm">
          <Card className="stack stack--sm">
            <div className="row row--between">
              <strong>完整备份（JSON）</strong>
              <span className="tag tag--moss">推荐</span>
            </div>
            <p className="tiny">可以再次导入恢复，包含全部本机数据。</p>
            <button type="button" className="btn btn--primary btn--sm" style={{ alignSelf: 'flex-start' }} onClick={backupNow}>
              <Icon name="download" size={16} />
              下载备份
            </button>
          </Card>

          <Card className="stack stack--sm">
            <div className="row row--between">
              <strong>产品清单（CSV）</strong>
              <span className="tag tag--plain">给同事看</span>
            </div>
            <p className="tiny">每行一件产品，含营养值、配料表、声称与公示状态。可用 Excel 打开。</p>
            <button type="button" className="btn btn--soft btn--sm" style={{ alignSelf: 'flex-start' }} onClick={exportProductsCsv} disabled={!products.length}>
              <Icon name="download" size={16} />
              下载产品 CSV
            </button>
            {!products.length ? <p className="tiny">还没有产品可以导出。</p> : null}
          </Card>

          <Card className="stack stack--sm">
            <div className="row row--between">
              <strong>修正清单（CSV）</strong>
              <span className="tag tag--plain">按等级</span>
            </div>
            <p className="tiny">含必改、建议改与提示三类，附依据与建议。</p>
            <button type="button" className="btn btn--soft btn--sm" style={{ alignSelf: 'flex-start' }} onClick={exportFixesCsv} disabled={!products.length}>
              <Icon name="download" size={16} />
              下载修正清单
            </button>
          </Card>

          <Card className="stack stack--sm">
            <div className="row row--between">
              <strong>打印自查报告</strong>
              <span className="tag tag--plain">A4</span>
            </div>
            <p className="tiny">打印的是当前页面视角下的自查结论与修正清单，页脚带判定基准日与规则版本。</p>
            <button type="button" className="btn btn--ghost btn--sm" style={{ alignSelf: 'flex-start' }} onClick={() => window.print()}>
              <Icon name="print" size={16} />
              打印
            </button>
          </Card>
        </div>
      </Section>

      <Section title="导入备份" sub="同机覆盖或换机恢复">
        <Card className="stack stack--sm">
          <p className="tiny">导入采用「合并」策略：已存在的键不覆盖，只补本机没有的。需要完全覆盖请先清空本机数据。</p>
          <input ref={fileRef} type="file" accept="application/json" className="m-file" onChange={(e) => restore(e.target.files?.[0])} aria-label="选择备份文件" />
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn btn--soft btn--sm" onClick={() => fileRef.current?.click()}>
              <Icon name="upload" size={16} />
              选择备份文件
            </button>
            <Link className="btn btn--ghost btn--sm" to="/merchant/import">
              批量导入产品
            </Link>
          </div>
          {restored ? <Notice tone={restored.startsWith('导入失败') ? 'ochre' : 'moss'}>{restored}</Notice> : null}
        </Card>
      </Section>

      <Section title="导出内容包含什么" sub={`店铺：${shopName}`}>
        <div className="m-rows card" style={{ padding: '4px 16px' }}>
          <div className="m-rowline">
            <span className="m-rowline__k">产品档案</span>
            <span className="m-rowline__v">名称、规格、基准、营养成分、配料、声称、致敏声明、预设问答</span>
          </div>
          <div className="m-rowline">
            <span className="m-rowline__k">版本记录</span>
            <span className="m-rowline__v">每个版本的快照与时间</span>
          </div>
          <div className="m-rowline">
            <span className="m-rowline__k">公示码</span>
            <span className="m-rowline__v">已生成载荷的字符串与生成时间</span>
          </div>
          <div className="m-rowline">
            <span className="m-rowline__k">不含</span>
            <span className="m-rowline__v">任何密钥、账号密码、照片原图</span>
          </div>
        </div>
        <p className="tiny" style={{ marginTop: 8 }}>
          判定基准日 {JUDGE_DATE} · 规则版本 {RULE_VERSION}。导出文件里不写结论，只写档案本身。
        </p>
      </Section>

      <Card className="card--flat stack stack--sm">
        <Notice tone="sand">备份文件请自己保管。里面是店铺的经营数据，虽然没有密钥，也不建议公开分享。</Notice>
        <Disclaimer kind="merchant" />
      </Card>
    </div>
  )
}
