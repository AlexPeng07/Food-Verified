/**
 * 食物数据增强（可重复运行）：
 * - 为 gi-foods.json 的 116 条食物补上指南表里的品类、子类与常用别名；
 * - 为 purine-foods.json 的条目补上常用别名；
 * 不改变任何原始数值与分级，只补检索与筛选需要的结构化字段。
 * 用法：node scripts/enrich-food-data.mjs
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const GI_PATH = path.join(ROOT, 'data', 'seed', 'gi-foods.json')
const PURINE_PATH = path.join(ROOT, 'data', 'seed', 'purine-foods.json')

const GI_GROUPS = [
  { category: '谷类及制品', subgroup: '整谷粒', names: ['小麦', '大麦', '黑麦', '荞麦', '黑米', '莜麦', '燕麦', '青稞', '玉米'] },
  { category: '谷类及制品', subgroup: '谷麸', names: ['稻麸', '燕麦麸', '青稞麸'] },
  { category: '谷类及制品', subgroup: '米饭', names: ['糙米饭', '大米饭', '糯米饭', '速食米饭'] },
  { category: '谷类及制品', subgroup: '粥', names: ['玉米粒粥', '燕麦片粥', '小米粥', '即食大米粥'] },
  { category: '谷类及制品', subgroup: '馒头', names: ['白面馒头'] },
  {
    category: '谷类及制品',
    subgroup: '面（粉）条',
    names: ['强化蛋白面条', '加鸡蛋面条', '硬质小麦面条', '通心面', '意大利面', '乌冬面', '全麦面', '黄豆挂面', '荞麦面条', '玉米面粗粉'],
  },
  { category: '谷类及制品', subgroup: '饼', names: ['玉米饼', '薄煎饼', '印度卷饼', '比萨饼', '烙饼', '米饼'] },
  { category: '方便食品', subgroup: '面包', names: ['黑麦粒面包', '大麦粒面包', '小麦粒面包', '全麦面包', '大麦面包', '燕麦面包', '高纤面包', '白面包'] },
  { category: '方便食品', subgroup: '饼干', names: ['燕麦粗粉饼干', '牛奶香脆饼干', '小麦饼干', '油酥脆饼干', '梳打饼干', '华夫饼干', '膨化薄脆饼干'] },
  {
    category: '薯类、淀粉及制品',
    subgroup: '薯类与淀粉制品',
    names: ['山药', '雪魔芋', '芋头（蒸）', '山芋', '土豆粉条', '藕粉', '苕粉', '豌豆粉丝', '土豆（煮、蒸、烤）', '土豆片（油炸）', '土豆泥', '红薯（煮）'],
  },
  { category: '豆类及制品', subgroup: '豆类', names: ['黄豆', '黑豆', '青豆', '绿豆', '蚕豆', '鹰嘴豆', '芸豆'] },
  { category: '豆类及制品', subgroup: '豆制品', names: ['豆腐', '豆腐干'] },
  { category: '蔬菜', subgroup: '蔬菜', names: ['芦笋', '菜花', '西兰花', '芹菜', '黄瓜', '茄子', '莴笋', '生菜', '青椒', '西红柿', '菠菜', '甜菜', '南瓜'] },
  {
    category: '水果及制品',
    subgroup: '水果及制品',
    names: ['苹果', '梨', '桃', '李子', '樱桃', '葡萄', '猕猴桃', '柑橘', '芒果', '芭蕉', '香蕉', '草莓', '菠萝', '哈密瓜', '水果罐头', '葡萄干', '西瓜'],
  },
  { category: '乳及乳制品', subgroup: '乳及乳制品', names: ['牛奶', '奶粉', '酸奶', '酸乳酪'] },
  { category: '坚果、种子', subgroup: '坚果、种子', names: ['花生', '腰果'] },
  { category: '糖果类', subgroup: '糖果类', names: ['巧克力', '乳糖', '葡萄糖', '麦芽糖', '白糖', '蜂蜜', '胶质软糖'] },
]

const GI_ALIASES = {
  小麦: ['麦子'],
  玉米: ['苞米', '棒子'],
  燕麦: ['皮燕麦'],
  莜麦: ['裸燕麦'],
  糙米饭: ['糙米'],
  大米饭: ['米饭', '白米饭'],
  速食米饭: ['方便米饭'],
  玉米粒粥: ['玉米粥'],
  燕麦片粥: ['燕麦粥'],
  小米粥: ['小米稀饭'],
  即食大米粥: ['即食粥', '方便粥'],
  白面馒头: ['馒头', '白馒头'],
  意大利面: ['意面'],
  通心面: ['通心粉'],
  全麦面: ['全麦面条'],
  比萨饼: ['披萨'],
  全麦面包: ['全麦吐司'],
  白面包: ['吐司', '白吐司'],
  梳打饼干: ['苏打饼干'],
  华夫饼干: ['华夫饼'],
  土豆粉条: ['土豆粉'],
  藕粉: ['莲藕粉'],
  豌豆粉丝: ['粉丝', '豌豆粉'],
  '土豆（煮、蒸、烤）': ['土豆', '马铃薯', '洋芋'],
  '土豆片（油炸）': ['薯片', '炸薯片'],
  土豆泥: ['马铃薯泥'],
  '红薯（煮）': ['红薯', '地瓜', '甘薯', '番薯'],
  山药: ['淮山', '薯蓣'],
  雪魔芋: ['魔芋'],
  '芋头（蒸）': ['芋头', '芋艿'],
  黄豆: ['大豆'],
  豆腐干: ['豆干', '香干'],
  菜花: ['花椰菜', '花菜'],
  西兰花: ['青花菜', '绿花菜'],
  莴笋: ['青笋', '莴苣'],
  生菜: ['叶用莴苣'],
  青椒: ['柿子椒', '甜椒', '菜椒'],
  西红柿: ['番茄'],
  樱桃: ['车厘子'],
  猕猴桃: ['奇异果'],
  柑橘: ['橘子', '橙子'],
  菠萝: ['凤梨'],
  哈密瓜: ['甜瓜'],
  水果罐头: ['糖水水果', '水果罐头（如桃、杏）'],
  牛奶: ['纯牛奶', '鲜奶'],
  奶粉: ['乳粉'],
  酸奶: ['酸牛奶', '发酵乳'],
  酸乳酪: ['优格'],
  花生: ['落花生', '长生果'],
  巧克力: ['朱古力'],
  白糖: ['白砂糖', '砂糖'],
  胶质软糖: ['软糖', '橡皮糖'],
}

const PURINE_ALIAS_RULES = [
  [/番茄|西红柿/, ['番茄', '西红柿']],
  [/马铃薯|土豆/, ['土豆', '马铃薯', '洋芋']],
  [/红薯|甘薯|山芋|地瓜/, ['红薯', '甘薯', '地瓜', '山芋']],
  [/酸奶|酸乳/, ['酸奶', '酸乳']],
  [/牛奶|牛乳/, ['牛奶', '牛乳']],
  [/黄豆|大豆/, ['黄豆', '大豆']],
  [/菜花|花椰菜/, ['菜花', '花椰菜', '花菜']],
  [/西兰花|青花菜/, ['西兰花', '青花菜']],
  [/菠萝|凤梨/, ['菠萝', '凤梨']],
  [/猕猴桃|奇异果/, ['猕猴桃', '奇异果']],
  [/樱桃|车厘子/, ['樱桃', '车厘子']],
  [/花生|落花生/, ['花生', '落花生']],
  [/核桃|胡桃/, ['核桃', '胡桃']],
  [/香菜|芫荽/, ['香菜', '芫荽']],
  [/卷心菜|圆白菜|包菜|甘蓝/, ['卷心菜', '圆白菜', '包菜', '甘蓝']],
  [/花蛤|蛤蜊|花甲/, ['花蛤', '蛤蜊', '花甲']],
  [/鱿鱼|枪乌贼/, ['鱿鱼', '枪乌贼']],
  [/鸡胸|鸡脯/, ['鸡胸肉', '鸡胸']],
  [/猪里脊|里脊/, ['猪里脊', '里脊']],
  [/金针菇|金菇/, ['金针菇', '金菇']],
  [/香菇|冬菇/, ['香菇', '冬菇']],
  [/木耳|黑木耳/, ['木耳', '黑木耳']],
  [/海带|昆布/, ['海带', '昆布']],
  [/紫菜/, ['紫菜']],
  [/鲫鱼|鲗鱼/, ['鲫鱼', '鲗鱼']],
  [/草鱼|鲩鱼/, ['草鱼', '鲩鱼']],
  [/鲤鱼/, ['鲤鱼']],
]

function main() {
  const gi = JSON.parse(fs.readFileSync(GI_PATH, 'utf8'))
  const byName = new Map()
  for (const g of GI_GROUPS) {
    for (const name of g.names) {
      if (byName.has(name)) throw new Error(`GI 分组重复：${name}`)
      byName.set(name, { category: g.category, subgroup: g.subgroup })
    }
  }
  const giNames = new Set(gi.items.map((it) => it.name))
  const missing = [...giNames].filter((n) => !byName.has(n))
  const extra = [...byName.keys()].filter((n) => !giNames.has(n))
  if (missing.length || extra.length) {
    throw new Error(`GI 分组与数据不一致：缺 ${missing.join('、') || '无'}；多 ${extra.join('、') || '无'}`)
  }
  const giItems = gi.items.map((it) => {
    const meta = byName.get(it.name)
    const aliases = (GI_ALIASES[it.name] ?? []).filter((a) => a !== it.name)
    return { ...it, category: meta.category, subgroup: meta.subgroup, ...(aliases.length ? { aliases } : {}) }
  })
  const giCounts = {}
  for (const it of giItems) giCounts[it.category] = (giCounts[it.category] ?? 0) + 1
  const giOut = {
    updatedAt: '2026-12-14',
    source: gi.source,
    count: gi.items.length,
    levels: gi.levels,
    note: `${gi.note} 已按指南表补充品类、子类与常用别名，方便筛选与检索。`,
    categoryCounts: giCounts,
    items: giItems,
  }
  fs.writeFileSync(GI_PATH, JSON.stringify(giOut, null, 1) + '\n')

  const purine = JSON.parse(fs.readFileSync(PURINE_PATH, 'utf8'))
  let aliasAdded = 0
  const purineItems = purine.items.map((it) => {
    const aliases = new Set()
    for (const [re, list] of PURINE_ALIAS_RULES) {
      if (re.test(it.name)) for (const a of list) if (a !== it.name) aliases.add(a)
    }
    const arr = [...aliases]
    if (arr.length) aliasAdded += 1
    return arr.length ? { ...it, aliases: arr } : it
  })
  const purineOut = {
    ...purine,
    updatedAt: '2026-12-14',
    note: `${purine.note} 已补充常见别名，方便同义检索。`,
    items: purineItems,
  }
  fs.writeFileSync(PURINE_PATH, JSON.stringify(purineOut, null, 1) + '\n')
  console.log(JSON.stringify({ gi: giItems.length, giCategories: giCounts, purine: purineItems.length, purineAliasAdded: aliasAdded }))
}

main()
