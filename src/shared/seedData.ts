import { GlossaryData, UNCATEGORIZED_DOMAIN_ID } from './types';

export function createSeedGlossaryData(): GlossaryData {
  const now = new Date().toISOString();

  return {
    schemaVersion: 1,
    domains: [
      { id: 'domain-cs', name: '计算机', color: '#4A7C9B', order: 0 },
      { id: 'domain-econ', name: '经济学', color: '#8C6D46', order: 1 },
      { id: 'domain-psych', name: '心理学', color: '#4D7C67', order: 2 },
      { id: 'domain-phil', name: '哲学', color: '#7D6188', order: 3 },
      { id: UNCATEGORIZED_DOMAIN_ID, name: '未分类', color: '#7A7D82', order: 4 },
    ],
    terms: [
      {
        id: 'seed-idempotency',
        term: 'Idempotency',
        zhTranslation: '幂等性',
        plainExplanation:
          '同一件事做 1 次和重复做 100 次，最终产生的结果完全一样。\n\n打个比方：按电梯按钮就是幂等的——你连按十下，电梯也只来一趟；但转账接口如果没做幂等，网络卡顿时手抖点两下，就可能扣两次钱。',
        domainId: 'domain-cs',
        tags: ['高频', '接口设计'],
        note: '常见于后端 API 设计与分布式系统重试场景。',
        relations: [
          { id: 'rel-seed-1', relation: '类比', targetLabel: '电梯按钮' },
          { id: 'rel-seed-2', relation: '应用场景', targetLabel: '支付防重复扣款' },
        ],
        pinned: true,
        favorite: true,
        order: 0,
        viewCount: 3,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'seed-sunk-cost',
        term: 'Sunk Cost',
        zhTranslation: '沉没成本',
        plainExplanation:
          '已经花出去、而且无论你怎么选都再也收不回来的钱、时间或精力。\n\n比如买了一张电影票，看了 20 分钟发现特别难看。票钱已经花掉回不来了，如果为了“不浪费票钱”硬撑着看完，等于又白搭进去两小时好时光。',
        domainId: 'domain-econ',
        tags: ['决策', '高频'],
        note: '做决定时只看未来收益，别被过去的投入绑架。',
        relations: [
          {
            id: 'rel-seed-3',
            relation: '对比',
            targetLabel: '机会成本',
          },
          {
            id: 'rel-seed-4',
            relation: '相关',
            targetLabel: '奥卡姆剃刀',
            targetTermId: 'seed-occams-razor',
          },
        ],
        pinned: true,
        favorite: false,
        order: 1,
        viewCount: 2,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'seed-cognitive-load',
        term: 'Cognitive Load',
        zhTranslation: '认知负荷',
        plainExplanation:
          '大脑在同一时间能处理的信息量上限，就像电脑的内存条。\n\n如果一个界面或一段话塞满术语、弹窗和杂乱颜色，大脑“内存爆了”，人就会瞬间烦躁、什么都看不进去。',
        domainId: 'domain-psych',
        tags: ['学习', '设计思维'],
        note: '好的笔记工具和排版，本质上都是在替大脑减负。',
        pinned: false,
        favorite: true,
        order: 0,
        viewCount: 1,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'seed-occams-razor',
        term: "Occam's Razor",
        zhTranslation: '奥卡姆剃刀',
        plainExplanation:
          '在同样能把一件事解释清楚的多个说法里，最简单、假设最少的那一个往往最靠谱。\n\n听到院子里传来蹄声，优先猜是马，而不是斑马——没有必要凭空多加一层复杂猜想。',
        domainId: 'domain-phil',
        tags: ['思维模型'],
        note: '原文常译作“如无必要，勿增实体”。',
        pinned: false,
        favorite: false,
        order: 1,
        viewCount: 1,
        createdAt: now,
        updatedAt: now,
      },
    ],
  };
}
