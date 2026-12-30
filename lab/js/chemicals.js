/**
 * ChemBench · 化学品与元素周期表数据库
 * 包含 65+ 可自由取用试剂、产物（沉淀/气体/络合物）以及 1-118 号元素完整数据
 */
(function (global) {
  'use strict';

  const ChemLab = (global.ChemLab = global.ChemLab || {});

  /**
   * 化学式对象字段说明：
   * id: 唯一标识
   * name: 中文名称
   * formula: 纯文本化学式
   * formulaHtml: 带上下标 HTML 化学式
   * category: solvent | acid | base | salt | metal | oxide | indicator | product
   * reagent: 是否在左侧试剂库显示（true = 随时可取用）
   * state: 'l' | 'aq' | 's' | 'g' (标准态/默认状态)
   * M: 摩尔质量 (g/mol)
   * density: 密度 (g/mL)
   * color: [r, g, b, a] 溶液或固体视觉颜色
   * solidColor: [r, g, b] 固体颗粒/沉淀颜色（若为固体或沉淀）
   * soluble: 是否易溶于水
   * acidType: 'strong_acid' | 'weak_acid' | 'strong_base' | 'weak_base' | 'neutral' | 'acid_salt' | 'base_salt'
   * protons: 强酸释放 H+ 数或强碱释放 OH- 数
   * pKa: 弱酸 pKa 或 弱碱共轭酸 pKa
   * ions: 电导率离子当量系数
   * flameColor: 焰色反应特征颜色 [hex, 颜色中文名]
   * hazard: 危险标识文字（可选）
   * boilingPoint: 沸点 (°C)
   * indicator: 指示剂变色函数 (pH) => [r, g, b, a]
   */
  const CHEMICALS = {
    // ==================== 溶剂与常见液体 ====================
    H2O: {
      id: 'H2O', name: '蒸馏水', formula: 'H2O', formulaHtml: 'H<sub>2</sub>O',
      category: 'solvent', reagent: true, state: 'l', M: 18.015, density: 1.0,
      color: [210, 232, 248, 0.24], soluble: true, acidType: 'neutral', ions: 0.001,
      boilingPoint: 100, desc: '去离子纯水，常用溶剂'
    },
    C2H5OH: {
      id: 'C2H5OH', name: '无水乙醇', formula: 'C2H5OH', formulaHtml: 'C<sub>2</sub>H<sub>5</sub>OH',
      category: 'solvent', reagent: true, state: 'l', M: 46.069, density: 0.789,
      color: [225, 238, 248, 0.22], soluble: true, acidType: 'neutral', ions: 0.01,
      boilingPoint: 78.4, hazard: '易燃', desc: '常用有机溶剂与燃料'
    },
    CH3COCH3: {
      id: 'CH3COCH3', name: '丙酮', formula: 'CH3COCH3', formulaHtml: 'CH<sub>3</sub>COCH<sub>3</sub>',
      category: 'solvent', reagent: true, state: 'l', M: 58.08, density: 0.784,
      color: [232, 240, 248, 0.2], soluble: true, acidType: 'neutral', ions: 0.01,
      boilingPoint: 56.0, hazard: '易燃', desc: '低沸点有机溶剂'
    },
    H2O2: {
      id: 'H2O2', name: '过氧化氢 (双氧水)', formula: 'H2O2', formulaHtml: 'H<sub>2</sub>O<sub>2</sub>',
      category: 'solvent', reagent: true, state: 'aq', M: 34.015, density: 1.11,
      color: [208, 236, 250, 0.28], soluble: true, acidType: 'weak_acid', pKa: 11.75, ions: 0.05,
      boilingPoint: 108, hazard: '氧化性', desc: '强氧化剂，遇 MnO₂ 或 KI 剧烈分解产氧'
    },

    // ==================== 酸类 ====================
    HCl: {
      id: 'HCl', name: '盐酸', formula: 'HCl', formulaHtml: 'HCl',
      category: 'acid', reagent: true, state: 'aq', M: 36.46, density: 1.08,
      color: [215, 236, 248, 0.25], soluble: true, acidType: 'strong_acid', protons: 1, ions: 42.6,
      hazard: '腐蚀', desc: '强一元无机酸'
    },
    H2SO4: {
      id: 'H2SO4', name: '硫酸', formula: 'H2SO4', formulaHtml: 'H<sub>2</sub>SO<sub>4</sub>',
      category: 'acid', reagent: true, state: 'aq', M: 98.079, density: 1.18,
      color: [220, 235, 245, 0.28], soluble: true, acidType: 'strong_acid', protons: 2, ions: 78.0,
      hazard: '强腐蚀', desc: '二元强酸，与 Ba²⁺ 生成不溶硫酸钡沉淀'
    },
    HNO3: {
      id: 'HNO3', name: '硝酸', formula: 'HNO3', formulaHtml: 'HNO<sub>3</sub>',
      category: 'acid', reagent: true, state: 'aq', M: 63.01, density: 1.15,
      color: [242, 240, 210, 0.28], soluble: true, acidType: 'strong_acid', protons: 1, ions: 42.1,
      hazard: '强氧化', desc: '强氧化性酸，浓硝酸与铜生成红棕色 NO₂'
    },
    H3PO4: {
      id: 'H3PO4', name: '磷酸', formula: 'H3PO4', formulaHtml: 'H<sub>3</sub>PO<sub>4</sub>',
      category: 'acid', reagent: true, state: 'aq', M: 97.994, density: 1.25,
      color: [224, 236, 244, 0.28], soluble: true, acidType: 'weak_acid', pKa: 2.15, ions: 18.0,
      desc: '中强三元酸'
    },
    CH3COOH: {
      id: 'CH3COOH', name: '乙酸 (醋酸)', formula: 'CH3COOH', formulaHtml: 'CH<sub>3</sub>COOH',
      category: 'acid', reagent: true, state: 'aq', M: 60.052, density: 1.05,
      color: [220, 235, 245, 0.24], soluble: true, acidType: 'weak_acid', pKa: 4.76, ions: 5.2,
      desc: '常见一元弱有机酸'
    },
    H2C2O4: {
      id: 'H2C2O4', name: '草酸 (乙二酸)', formula: 'H2C2O4', formulaHtml: 'H<sub>2</sub>C<sub>2</sub>O<sub>4</sub>',
      category: 'acid', reagent: true, state: 'aq', M: 90.03, density: 1.06,
      color: [225, 238, 246, 0.25], soluble: true, acidType: 'weak_acid', pKa: 1.25, ions: 16.0,
      desc: '强还原性二元弱酸，可使酸性高锰酸钾褪色'
    },
    C6H8O7: {
      id: 'C6H8O7', name: '柠檬酸', formula: 'C6H8O7', formulaHtml: 'C<sub>6</sub>H<sub>8</sub>O<sub>7</sub>',
      category: 'acid', reagent: true, state: 's', M: 192.124, density: 1.665,
      color: [235, 242, 248, 0.25], solidColor: [244, 245, 247], soluble: true, acidType: 'weak_acid', pKa: 3.13, ions: 9.5,
      desc: '白色结晶三元有机弱酸'
    },

    // ==================== 碱类 ====================
    NaOH: {
      id: 'NaOH', name: '氢氧化钠', formula: 'NaOH', formulaHtml: 'NaOH',
      category: 'base', reagent: true, state: 'aq', M: 39.997, density: 1.11,
      color: [215, 234, 248, 0.26], solidColor: [245, 247, 250], soluble: true, acidType: 'strong_base', protons: 1, ions: 24.8,
      flameColor: ['#ffaa00', '亮黄色 (Na⁺)'], hazard: '强腐蚀', desc: '烧碱，强一元碱'
    },
    KOH: {
      id: 'KOH', name: '氢氧化钾', formula: 'KOH', formulaHtml: 'KOH',
      category: 'base', reagent: true, state: 'aq', M: 56.106, density: 1.12,
      color: [215, 234, 248, 0.26], solidColor: [244, 246, 248], soluble: true, acidType: 'strong_base', protons: 1, ions: 27.1,
      flameColor: ['#c084fc', '浅紫色 (K⁺)'], hazard: '强腐蚀', desc: '苛性钾，强碱'
    },
    CaOH2: {
      id: 'CaOH2', name: '氢氧化钙 (澄清石灰水)', formula: 'Ca(OH)2', formulaHtml: 'Ca(OH)<sub>2</sub>',
      category: 'base', reagent: true, state: 'aq', M: 74.093, density: 1.02,
      color: [228, 238, 246, 0.3], solidColor: [242, 243, 245], soluble: true, acidType: 'strong_base', protons: 2, ions: 36.0,
      flameColor: ['#ea580c', '砖红色 (Ca²⁺)'], desc: '熟石灰水溶液，遇 CO₂ 变浑浊'
    },
    NH3H2O: {
      id: 'NH3H2O', name: '氨水', formula: 'NH3·H2O', formulaHtml: 'NH<sub>3</sub>·H<sub>2</sub>O',
      category: 'base', reagent: true, state: 'aq', M: 35.046, density: 0.96,
      color: [218, 236, 246, 0.25], soluble: true, acidType: 'weak_base', pKa: 9.25, ions: 4.5,
      hazard: '刺激性', desc: '一元弱碱，过量可与 Cu(OH)₂ 生成深蓝铜氨络合物'
    },
    BaOH2: {
      id: 'BaOH2', name: '氢氧化钡', formula: 'Ba(OH)2', formulaHtml: 'Ba(OH)<sub>2</sub>',
      category: 'base', reagent: true, state: 'aq', M: 171.34, density: 1.08,
      color: [224, 236, 246, 0.28], solidColor: [245, 245, 247], soluble: true, acidType: 'strong_base', protons: 2, ions: 44.0,
      flameColor: ['#a3e635', '黄绿色 (Ba²⁺)'], hazard: '有毒', desc: '二元强碱'
    },

    // ==================== 盐类 ====================
    NaCl: {
      id: 'NaCl', name: '氯化钠', formula: 'NaCl', formulaHtml: 'NaCl',
      category: 'salt', reagent: true, state: 'aq', M: 58.44, density: 2.16,
      color: [216, 234, 248, 0.24], solidColor: [246, 247, 250], soluble: true, acidType: 'neutral', ions: 12.6,
      flameColor: ['#ffaa00', '亮黄色 (Na⁺)'], desc: '食盐，遇 AgNO₃ 生成白色 AgCl 沉淀'
    },
    Na2CO3: {
      id: 'Na2CO3', name: '碳酸钠 (纯碱)', formula: 'Na2CO3', formulaHtml: 'Na<sub>2</sub>CO<sub>3</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 105.988, density: 2.54,
      color: [220, 236, 248, 0.26], solidColor: [245, 246, 248], soluble: true, acidType: 'weak_base', pKa: 10.33, ions: 22.0,
      flameColor: ['#ffaa00', '亮黄色 (Na⁺)'], desc: '纯碱，水解呈碱性，遇酸大量产生 CO₂'
    },
    NaHCO3: {
      id: 'NaHCO3', name: '碳酸氢钠 (小苏打)', formula: 'NaHCO3', formulaHtml: 'NaHCO<sub>3</sub>',
      category: 'salt', reagent: true, state: 's', M: 84.007, density: 2.20,
      color: [220, 236, 248, 0.26], solidColor: [247, 248, 250], soluble: true, acidType: 'weak_base', pKa: 8.3, ions: 10.0,
      flameColor: ['#ffaa00', '亮黄色 (Na⁺)'], desc: '小苏打，受热分解并遇酸剧烈产生 CO₂'
    },
    CaCO3: {
      id: 'CaCO3', name: '碳酸钙 (大理石)', formula: 'CaCO3', formulaHtml: 'CaCO<sub>3</sub>',
      category: 'salt', reagent: true, state: 's', M: 100.086, density: 2.71,
      color: [240, 240, 238, 0.95], solidColor: [236, 236, 232], soluble: false, acidType: 'neutral', ions: 0.05,
      flameColor: ['#ea580c', '砖红色 (Ca²⁺)'], desc: '白色不溶固体，遇盐酸制 CO₂，高温分解'
    },
    CuSO4: {
      id: 'CuSO4', name: '硫酸铜溶液', formula: 'CuSO4', formulaHtml: 'CuSO<sub>4</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 159.609, density: 3.60,
      color: [18, 138, 232, 0.62], solidColor: [236, 240, 244], soluble: true, acidType: 'weak_acid', pKa: 5.5, ions: 24.0,
      flameColor: ['#22c55e', '翠绿色 (Cu²⁺)'], desc: '天蓝色水溶液，可与碱生成蓝色 Cu(OH)₂ 沉淀'
    },
    CuSO4_5H2O: {
      id: 'CuSO4_5H2O', name: '五水硫酸铜 (胆矾)', formula: 'CuSO4·5H2O', formulaHtml: 'CuSO<sub>4</sub>·5H<sub>2</sub>O',
      category: 'salt', reagent: true, state: 's', M: 249.685, density: 2.286,
      color: [20, 128, 224, 0.85], solidColor: [32, 136, 230], soluble: true, acidType: 'weak_acid', pKa: 5.5, ions: 22.0,
      flameColor: ['#22c55e', '翠绿色 (Cu²⁺)'], desc: '蓝色晶体，加热失去结晶水变白'
    },
    AgNO3: {
      id: 'AgNO3', name: '硝酸银', formula: 'AgNO3', formulaHtml: 'AgNO<sub>3</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 169.87, density: 4.35,
      color: [215, 232, 246, 0.25], solidColor: [242, 242, 245], soluble: true, acidType: 'neutral', ions: 13.3,
      hazard: '氧化/腐蚀', desc: '检验卤素离子的常用试剂'
    },
    BaCl2: {
      id: 'BaCl2', name: '氯化钡', formula: 'BaCl2', formulaHtml: 'BaCl<sub>2</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 208.23, density: 3.86,
      color: [218, 234, 246, 0.25], solidColor: [245, 245, 246], soluble: true, acidType: 'neutral', ions: 28.0,
      flameColor: ['#a3e635', '黄绿色 (Ba²⁺)'], hazard: '有毒', desc: '检验 SO₄²⁻ 生成白色 BaSO₄ 沉淀'
    },
    FeCl3: {
      id: 'FeCl3', name: '氯化铁', formula: 'FeCl3', formulaHtml: 'FeCl<sub>3</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 162.2, density: 2.90,
      color: [206, 132, 16, 0.68], solidColor: [110, 62, 22], soluble: true, acidType: 'weak_acid', pKa: 3.0, ions: 36.0,
      desc: '棕黄色溶液，遇 KSCN 呈血红，遇亚铁氰化钾呈普鲁士蓝'
    },
    FeSO4: {
      id: 'FeSO4', name: '硫酸亚铁', formula: 'FeSO4', formulaHtml: 'FeSO<sub>4</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 151.91, density: 2.84,
      color: [112, 206, 152, 0.52], solidColor: [144, 220, 178], soluble: true, acidType: 'weak_acid', pKa: 5.8, ions: 23.0,
      desc: '浅绿色溶液，具还原性'
    },
    KMnO4: {
      id: 'KMnO4', name: '高锰酸钾', formula: 'KMnO4', formulaHtml: 'KMnO<sub>4</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 158.034, density: 2.70,
      color: [152, 18, 128, 0.86], solidColor: [68, 20, 74], soluble: true, acidType: 'neutral', ions: 13.4,
      flameColor: ['#c084fc', '浅紫色 (K⁺)'], hazard: '强氧化', desc: '深紫红色强氧化剂，受热分解产 O₂'
    },
    K2Cr2O7: {
      id: 'K2Cr2O7', name: '重铬酸钾', formula: 'K2Cr2O7', formulaHtml: 'K<sub>2</sub>Cr<sub>2</sub>O<sub>7</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 294.185, density: 2.68,
      color: [238, 114, 18, 0.78], solidColor: [232, 102, 14], soluble: true, acidType: 'weak_acid', pKa: 5.0, ions: 24.0,
      hazard: '强氧化/剧毒', desc: '橙红色强氧化剂，酸性还原变 Cr³⁺ 绿色'
    },
    KI: {
      id: 'KI', name: '碘化钾', formula: 'KI', formulaHtml: 'KI',
      category: 'salt', reagent: true, state: 'aq', M: 166.003, density: 3.12,
      color: [220, 236, 246, 0.25], solidColor: [248, 248, 245], soluble: true, acidType: 'neutral', ions: 15.0,
      flameColor: ['#c084fc', '浅紫色 (K⁺)'], desc: '遇 Pb(NO₃)₂ 生成金黄色 PbI₂ 黄金雨'
    },
    KSCN: {
      id: 'KSCN', name: '硫氰化钾', formula: 'KSCN', formulaHtml: 'KSCN',
      category: 'salt', reagent: true, state: 'aq', M: 97.18, density: 1.89,
      color: [222, 235, 246, 0.25], solidColor: [246, 246, 246], soluble: true, acidType: 'neutral', ions: 14.0,
      desc: 'Fe³⁺ 灵敏检验试剂，生成血红色 Fe(SCN)₃'
    },
    K4FeCN6: {
      id: 'K4FeCN6', name: '亚铁氰化钾 (黄血盐)', formula: 'K4[Fe(CN)6]', formulaHtml: 'K<sub>4</sub>[Fe(CN)<sub>6</sub>]',
      category: 'salt', reagent: true, state: 'aq', M: 368.35, density: 1.85,
      color: [246, 232, 134, 0.45], solidColor: [242, 224, 106], soluble: true, acidType: 'neutral', ions: 46.0,
      desc: '遇 Fe³⁺ 生成深蓝色普鲁士蓝沉淀'
    },
    PbNO32: {
      id: 'PbNO32', name: '硝酸铅', formula: 'Pb(NO3)2', formulaHtml: 'Pb(NO<sub>3</sub>)<sub>2</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 331.2, density: 4.53,
      color: [218, 234, 246, 0.26], solidColor: [246, 246, 246], soluble: true, acidType: 'weak_acid', pKa: 5.5, ions: 26.0,
      hazard: '重金属有毒', desc: '遇 KI 生成金黄色 PbI₂ 沉淀'
    },
    Na2S2O3: {
      id: 'Na2S2O3', name: '硫代硫酸钠 (海波)', formula: 'Na2S2O3', formulaHtml: 'Na<sub>2</sub>S<sub>2</sub>O<sub>3</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 158.11, density: 1.67,
      color: [218, 234, 246, 0.25], solidColor: [246, 248, 250], soluble: true, acidType: 'neutral', ions: 24.0,
      desc: '遇酸歧化生成淡黄色硫沉淀与 SO₂；还原碘单质'
    },
    Na2SO3: {
      id: 'Na2SO3', name: '亚硫酸钠', formula: 'Na2SO3', formulaHtml: 'Na<sub>2</sub>SO<sub>3</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 126.04, density: 2.63,
      color: [220, 236, 246, 0.25], solidColor: [244, 246, 248], soluble: true, acidType: 'weak_base', pKa: 7.2, ions: 22.0,
      desc: '遇强酸产生 SO₂ 气体，具强还原性'
    },
    Na2SO4: {
      id: 'Na2SO4', name: '硫酸钠', formula: 'Na2SO4', formulaHtml: 'Na<sub>2</sub>SO<sub>4</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 142.04, density: 2.66,
      color: [218, 235, 246, 0.24], solidColor: [246, 247, 248], soluble: true, acidType: 'neutral', ions: 26.0,
      desc: '中性硫酸盐'
    },
    NH4Cl: {
      id: 'NH4Cl', name: '氯化铵', formula: 'NH4Cl', formulaHtml: 'NH<sub>4</sub>Cl',
      category: 'salt', reagent: true, state: 's', M: 53.49, density: 1.53,
      color: [220, 235, 246, 0.25], solidColor: [246, 248, 250], soluble: true, acidType: 'weak_acid', pKa: 9.25, ions: 15.0,
      desc: '溶于水吸热，与强碱加热放出氨气'
    },
    CaCl2: {
      id: 'CaCl2', name: '氯化钙', formula: 'CaCl2', formulaHtml: 'CaCl<sub>2</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 110.98, density: 2.15,
      color: [220, 235, 246, 0.25], solidColor: [246, 246, 248], soluble: true, acidType: 'neutral', ions: 27.0,
      flameColor: ['#ea580c', '砖红色 (Ca²⁺)'], desc: '遇碳酸钠生成白色碳酸钙沉淀'
    },
    MgSO4: {
      id: 'MgSO4', name: '硫酸镁', formula: 'MgSO4', formulaHtml: 'MgSO<sub>4</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 120.366, density: 2.66,
      color: [220, 236, 246, 0.25], solidColor: [246, 247, 248], soluble: true, acidType: 'neutral', ions: 21.0,
      desc: '遇强碱生成白色氢氧化镁沉淀'
    },
    AlCl3: {
      id: 'AlCl3', name: '氯化铝', formula: 'AlCl3', formulaHtml: 'AlCl<sub>3</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 133.34, density: 2.48,
      color: [220, 236, 246, 0.26], solidColor: [244, 245, 240], soluble: true, acidType: 'weak_acid', pKa: 4.9, ions: 34.0,
      desc: '遇碱生成两性白色 Al(OH)₃ 沉淀，过量 NaOH 可复溶'
    },
    KCl: {
      id: 'KCl', name: '氯化钾', formula: 'KCl', formulaHtml: 'KCl',
      category: 'salt', reagent: true, state: 's', M: 74.55, density: 1.98,
      color: [218, 234, 246, 0.24], solidColor: [246, 246, 248], soluble: true, acidType: 'neutral', ions: 15.0,
      flameColor: ['#c084fc', '浅紫色 (K⁺)'], desc: '常用钾盐，焰色呈浅紫色'
    },
    KClO3: {
      id: 'KClO3', name: '氯酸钾', formula: 'KClO3', formulaHtml: 'KClO<sub>3</sub>',
      category: 'salt', reagent: true, state: 's', M: 122.55, density: 2.32,
      color: [224, 236, 246, 0.25], solidColor: [247, 247, 249], soluble: true, acidType: 'neutral', ions: 13.8,
      hazard: '强氧化', desc: '在 MnO₂ 催化下加热分解制取氧气'
    },
    NaClO: {
      id: 'NaClO', name: '次氯酸钠 (84消毒液)', formula: 'NaClO', formulaHtml: 'NaClO',
      category: 'salt', reagent: true, state: 'aq', M: 74.44, density: 1.11,
      color: [236, 244, 212, 0.34], soluble: true, acidType: 'weak_base', pKa: 7.53, ions: 13.0,
      hazard: '强氧化/禁混盐酸', desc: '遇盐酸剧烈产生黄绿色有毒氯气 Cl₂'
    },
    LiCl: {
      id: 'LiCl', name: '氯化锂', formula: 'LiCl', formulaHtml: 'LiCl',
      category: 'salt', reagent: true, state: 's', M: 42.39, density: 2.07,
      color: [220, 236, 246, 0.24], solidColor: [248, 248, 248], soluble: true, acidType: 'neutral', ions: 11.5,
      flameColor: ['#dc2626', '紫红色 (Li⁺)'], desc: '焰色反应呈深紫红色'
    },
    SrCl2: {
      id: 'SrCl2', name: '氯化锶', formula: 'SrCl2', formulaHtml: 'SrCl<sub>2</sub>',
      category: 'salt', reagent: true, state: 's', M: 158.53, density: 3.05,
      color: [220, 236, 246, 0.24], solidColor: [246, 246, 248], soluble: true, acidType: 'neutral', ions: 26.0,
      flameColor: ['#e11d48', '洋红色 (Sr²⁺)'], desc: '焰色反应呈鲜艳洋红色'
    },

    // ==================== 单质与金属 ====================
    Na: {
      id: 'Na', name: '金属钠', formula: 'Na', formulaHtml: 'Na',
      category: 'metal', reagent: true, state: 's', M: 22.99, density: 0.97,
      color: [204, 210, 218, 0.95], solidColor: [204, 210, 218], soluble: false, acidType: 'neutral', ions: 0,
      flameColor: ['#ffaa00', '亮黄色 (Na⁺)'], hazard: '遇水剧烈反应', desc: '银白色活泼碱金属，遇水浮游熔响并放氢'
    },
    K: {
      id: 'K', name: '金属钾', formula: 'K', formulaHtml: 'K',
      category: 'metal', reagent: true, state: 's', M: 39.098, density: 0.86,
      color: [198, 204, 214, 0.95], solidColor: [198, 204, 214], soluble: false, acidType: 'neutral', ions: 0,
      flameColor: ['#c084fc', '浅紫色 (K⁺)'], hazard: '遇水燃爆', desc: '极活泼碱金属，遇水剧烈燃烧并呈紫色火焰'
    },
    Mg: {
      id: 'Mg', name: '镁带 / 镁粉', formula: 'Mg', formulaHtml: 'Mg',
      category: 'metal', reagent: true, state: 's', M: 24.305, density: 1.74,
      color: [212, 216, 222, 0.95], solidColor: [212, 216, 222], soluble: false, acidType: 'neutral', ions: 0,
      hazard: '易燃', desc: '活泼金属，遇酸迅速剧烈反应产 H₂'
    },
    Al: {
      id: 'Al', name: '铝片 / 铝粉', formula: 'Al', formulaHtml: 'Al',
      category: 'metal', reagent: true, state: 's', M: 26.982, density: 2.70,
      color: [195, 202, 210, 0.95], solidColor: [195, 202, 210], soluble: false, acidType: 'neutral', ions: 0,
      desc: '两性金属，既能与酸反应又能与强碱反应产 H₂'
    },
    Zn: {
      id: 'Zn', name: '锌粒', formula: 'Zn', formulaHtml: 'Zn',
      category: 'metal', reagent: true, state: 's', M: 65.38, density: 7.14,
      color: [164, 174, 184, 0.95], solidColor: [164, 174, 184], soluble: false, acidType: 'neutral', ions: 0,
      desc: '实验室制取氢气常用金属'
    },
    Fe: {
      id: 'Fe', name: '铁粉 / 铁钉', formula: 'Fe', formulaHtml: 'Fe',
      category: 'metal', reagent: true, state: 's', M: 55.845, density: 7.87,
      color: [112, 118, 126, 0.95], solidColor: [108, 114, 122], soluble: false, acidType: 'neutral', ions: 0,
      desc: '与酸生成浅绿 Fe²⁺，可置换硫酸铜中的铜'
    },
    Cu: {
      id: 'Cu', name: '铜片 / 铜粉', formula: 'Cu', formulaHtml: 'Cu',
      category: 'metal', reagent: true, state: 's', M: 63.546, density: 8.96,
      color: [198, 108, 64, 0.96], solidColor: [198, 108, 64], soluble: false, acidType: 'neutral', ions: 0,
      flameColor: ['#22c55e', '翠绿色 (Cu²⁺)'], desc: '紫红色金属，与硝酸或硝酸银反应'
    },
    C: {
      id: 'C', name: '活性炭 / 碳粉', formula: 'C', formulaHtml: 'C',
      category: 'metal', reagent: true, state: 's', M: 12.011, density: 2.1,
      color: [38, 42, 46, 0.96], solidColor: [38, 42, 46], soluble: false, acidType: 'neutral', ions: 0,
      desc: '黑色固体，高温还原剂'
    },
    S: {
      id: 'S', name: '硫粉', formula: 'S', formulaHtml: 'S',
      category: 'metal', reagent: true, state: 's', M: 32.06, density: 2.07,
      color: [232, 212, 54, 0.95], solidColor: [232, 212, 54], soluble: false, acidType: 'neutral', ions: 0,
      desc: '淡黄色粉末固体'
    },
    I2: {
      id: 'I2', name: '碘水 / 碘单质', formula: 'I2', formulaHtml: 'I<sub>2</sub>',
      category: 'metal', reagent: true, state: 'aq', M: 253.808, density: 4.93,
      color: [164, 92, 24, 0.72], solidColor: [74, 42, 86], soluble: true, acidType: 'neutral', ions: 0.2,
      desc: '棕黄色碘液，遇淀粉变深蓝色，遇硫代硫酸钠褪色'
    },

    // ==================== 氧化物与催化剂 ====================
    MnO2: {
      id: 'MnO2', name: '二氧化锰 (催化剂)', formula: 'MnO2', formulaHtml: 'MnO<sub>2</sub>',
      category: 'oxide', reagent: true, state: 's', M: 86.937, density: 5.03,
      color: [44, 42, 46, 0.96], solidColor: [44, 42, 46], soluble: false, acidType: 'neutral', ions: 0,
      desc: '黑色粉末，催化 H₂O₂ 和 KClO₃ 分解产氧'
    },
    CuO: {
      id: 'CuO', name: '氧化铜', formula: 'CuO', formulaHtml: 'CuO',
      category: 'oxide', reagent: true, state: 's', M: 79.545, density: 6.31,
      color: [40, 42, 46, 0.96], solidColor: [40, 42, 46], soluble: false, acidType: 'neutral', ions: 0,
      desc: '黑色碱性氧化物，溶于酸得蓝色溶液'
    },
    Fe2O3: {
      id: 'Fe2O3', name: '氧化铁 (铁红)', formula: 'Fe2O3', formulaHtml: 'Fe<sub>2</sub>O<sub>3</sub>',
      category: 'oxide', reagent: true, state: 's', M: 159.69, density: 5.24,
      color: [156, 54, 34, 0.96], solidColor: [156, 54, 34], soluble: false, acidType: 'neutral', ions: 0,
      desc: '红棕色铁锈主成分，溶于盐酸生成黄色 FeCl₃'
    },
    CaO: {
      id: 'CaO', name: '氧化钙 (生石灰)', formula: 'CaO', formulaHtml: 'CaO',
      category: 'oxide', reagent: true, state: 's', M: 56.077, density: 3.34,
      color: [238, 238, 232, 0.95], solidColor: [238, 238, 232], soluble: false, acidType: 'neutral', ions: 0,
      hazard: '遇水剧烈放热', desc: '生石灰，遇水剧烈放热生成熟石灰'
    },
    Na2O2: {
      id: 'Na2O2', name: '过氧化钠', formula: 'Na2O2', formulaHtml: 'Na<sub>2</sub>O<sub>2</sub>',
      category: 'oxide', reagent: true, state: 's', M: 77.98, density: 2.805,
      color: [242, 226, 134, 0.96], solidColor: [242, 226, 134], soluble: false, acidType: 'neutral', ions: 0,
      hazard: '强氧化/遇水放热', desc: '淡黄色固体，遇水剧烈生成 NaOH 并放出 O₂'
    },

    // ==================== 酸碱指示剂与有机试剂 ====================
    Phenolphthalein: {
      id: 'Phenolphthalein', name: '酚酞指示剂', formula: 'C20H14O4', formulaHtml: 'C<sub>20</sub>H<sub>14</sub>O<sub>4</sub> (酚酞)',
      category: 'indicator', reagent: true, state: 'aq', M: 318.32, density: 0.92,
      color: [224, 236, 246, 0.2], soluble: true, acidType: 'neutral', ions: 0.01,
      desc: '酸碱指示剂：pH < 8.2 无色，8.2~10.0 粉红，> 10.0 深紫红',
      indicator: function (ph) {
        if (ph < 8.1) return null;
        if (ph < 9.8) {
          const t = (ph - 8.1) / 1.7;
          return [236, 72, 153, 0.18 + t * 0.56];
        }
        return [219, 39, 119, 0.78];
      }
    },
    MethylOrange: {
      id: 'MethylOrange', name: '甲基橙指示剂', formula: 'C14H14N3NaO3S', formulaHtml: '甲基橙 (MO)',
      category: 'indicator', reagent: true, state: 'aq', M: 327.33, density: 1.0,
      color: [245, 158, 11, 0.55], soluble: true, acidType: 'neutral', ions: 0.05,
      desc: '变色范围 pH 3.1(红) ~ 4.4(黄)',
      indicator: function (ph) {
        if (ph <= 3.1) return [220, 38, 38, 0.72];
        if (ph >= 4.4) return [250, 204, 21, 0.65];
        return [249, 115, 22, 0.70];
      }
    },
    Litmus: {
      id: 'Litmus', name: '紫色石蕊试液', formula: 'Litmus', formulaHtml: '石蕊试液',
      category: 'indicator', reagent: true, state: 'aq', M: 300.0, density: 1.0,
      color: [126, 87, 194, 0.65], soluble: true, acidType: 'neutral', ions: 0.02,
      desc: '遇酸变红 (pH<5)，中性紫色，遇碱变蓝 (pH>8)',
      indicator: function (ph) {
        if (ph < 5.0) return [225, 45, 62, 0.72];
        if (ph > 8.0) return [37, 99, 235, 0.72];
        return [126, 87, 194, 0.65];
      }
    },
    BTB: {
      id: 'BTB', name: '溴百里酚蓝 (BTB)', formula: 'C27H28Br2O5S', formulaHtml: '溴百里酚蓝',
      category: 'indicator', reagent: true, state: 'aq', M: 624.38, density: 1.0,
      color: [34, 165, 92, 0.62], soluble: true, acidType: 'neutral', ions: 0.02,
      desc: '酸黄 (<6.0) · 中绿 (6.0~7.6) · 碱蓝 (>7.6)',
      indicator: function (ph) {
        if (ph < 6.0) return [234, 179, 8, 0.70];
        if (ph > 7.6) return [29, 78, 216, 0.72];
        return [22, 163, 74, 0.68];
      }
    },
    Starch: {
      id: 'Starch', name: '淀粉溶液', formula: '(C6H10O5)n', formulaHtml: '(C<sub>6</sub>H<sub>10</sub>O<sub>5</sub>)<sub>n</sub>',
      category: 'indicator', reagent: true, state: 'aq', M: 162.14, density: 1.02,
      color: [238, 240, 244, 0.42], soluble: true, acidType: 'neutral', ions: 0.01,
      desc: '遇碘单质 (I₂) 立即显特征深蓝色'
    },
    Glucose: {
      id: 'Glucose', name: '葡萄糖溶液', formula: 'C6H12O6', formulaHtml: 'C<sub>6</sub>H<sub>12</sub>O<sub>6</sub>',
      category: 'organic', reagent: true, state: 'aq', M: 180.156, density: 1.08,
      color: [226, 238, 246, 0.26], solidColor: [248, 248, 248], soluble: true, acidType: 'neutral', ions: 0.01,
      desc: '还原糖，与新制 Cu(OH)₂ 共热生成砖红色 Cu₂O 沉淀'
    },

    // ==================== 扩充溶剂与有机液体 ====================
    CH3OH: {
      id: 'CH3OH', name: '无水甲醇', formula: 'CH3OH', formulaHtml: 'CH<sub>3</sub>OH',
      category: 'solvent', reagent: true, state: 'l', M: 32.04, density: 0.792,
      color: [224, 238, 248, 0.22], soluble: true, acidType: 'neutral', ions: 0.01,
      boilingPoint: 64.7, hazard: '易燃/有毒', desc: '常见极性有机溶剂，与硼酸燃烧呈绿色火焰'
    },
    DiethylEther: {
      id: 'DiethylEther', name: '乙醚', formula: '(C2H5)2O', formulaHtml: '(C<sub>2</sub>H<sub>5</sub>)<sub>2</sub>O',
      category: 'solvent', reagent: true, state: 'l', M: 74.12, density: 0.713,
      color: [236, 242, 248, 0.20], soluble: false, acidType: 'neutral', ions: 0.0,
      boilingPoint: 34.6, hazard: '极易燃/麻醉', desc: '超低沸点萃取有机溶剂'
    },
    CHCl3: {
      id: 'CHCl3', name: '氯仿 (三氯甲烷)', formula: 'CHCl3', formulaHtml: 'CHCl<sub>3</sub>',
      category: 'solvent', reagent: true, state: 'l', M: 119.38, density: 1.489,
      color: [230, 240, 246, 0.24], soluble: false, acidType: 'neutral', ions: 0.0,
      boilingPoint: 61.2, hazard: '有毒', desc: '高密度有机萃取溶剂，位于水层下方'
    },
    CCl4: {
      id: 'CCl4', name: '四氯化碳', formula: 'CCl4', formulaHtml: 'CCl<sub>4</sub>',
      category: 'solvent', reagent: true, state: 'l', M: 153.82, density: 1.594,
      color: [228, 238, 246, 0.24], soluble: false, acidType: 'neutral', ions: 0.0,
      boilingPoint: 76.7, hazard: '有毒', desc: '萃取碘单质呈紫红色、萃取溴呈橙红色'
    },
    Hexane: {
      id: 'Hexane', name: '正己烷', formula: 'C6H14', formulaHtml: 'C<sub>6</sub>H<sub>14</sub>',
      category: 'solvent', reagent: true, state: 'l', M: 86.18, density: 0.655,
      color: [236, 242, 248, 0.20], soluble: false, acidType: 'neutral', ions: 0.0,
      boilingPoint: 68.7, hazard: '易燃', desc: '非极性烷烃溶剂，密度小于水'
    },
    Toluene: {
      id: 'Toluene', name: '甲苯', formula: 'C7H8', formulaHtml: 'C<sub>7</sub>H<sub>8</sub>',
      category: 'solvent', reagent: true, state: 'l', M: 92.14, density: 0.867,
      color: [234, 240, 246, 0.22], soluble: false, acidType: 'neutral', ions: 0.0,
      boilingPoint: 110.6, hazard: '易燃', desc: '芳香烃溶剂，可被酸性高锰酸钾氧化'
    },
    Glycerol: {
      id: 'Glycerol', name: '丙三醇 (甘油)', formula: 'C3H8O3', formulaHtml: 'C<sub>3</sub>H<sub>8</sub>O<sub>3</sub>',
      category: 'solvent', reagent: true, state: 'l', M: 92.09, density: 1.261,
      color: [232, 240, 245, 0.34], soluble: true, acidType: 'neutral', ions: 0.01,
      boilingPoint: 290.0, desc: '黏稠多元醇，遇高锰酸钾固体可剧烈氧化自燃！'
    },
    DMSO: {
      id: 'DMSO', name: '二甲基亚砜 (DMSO)', formula: '(CH3)2SO', formulaHtml: '(CH<sub>3</sub>)<sub>2</sub>SO',
      category: 'solvent', reagent: true, state: 'l', M: 78.13, density: 1.10,
      color: [232, 238, 245, 0.26], soluble: true, acidType: 'neutral', ions: 0.01,
      boilingPoint: 189.0, desc: '万能极性非质子有机溶剂'
    },

    // ==================== 扩充酸类 ====================
    HF: {
      id: 'HF', name: '氢氟酸', formula: 'HF', formulaHtml: 'HF',
      category: 'acid', reagent: true, state: 'aq', M: 20.01, density: 1.15,
      color: [218, 236, 246, 0.25], soluble: true, acidType: 'weak_acid', pKa: 3.17, ions: 12.0,
      hazard: '剧毒/蚀玻璃', desc: '唯一能腐蚀二氧化硅玻璃的弱酸'
    },
    HBr: {
      id: 'HBr', name: '氢溴酸', formula: 'HBr', formulaHtml: 'HBr',
      category: 'acid', reagent: true, state: 'aq', M: 80.91, density: 1.49,
      color: [238, 234, 210, 0.28], soluble: true, acidType: 'strong_acid', protons: 1, ions: 42.8,
      hazard: '强腐蚀', desc: '强一元氢卤酸'
    },
    HI: {
      id: 'HI', name: '氢碘酸', formula: 'HI', formulaHtml: 'HI',
      category: 'acid', reagent: true, state: 'aq', M: 127.91, density: 1.70,
      color: [242, 224, 184, 0.32], soluble: true, acidType: 'strong_acid', protons: 1, ions: 42.7,
      hazard: '强腐蚀', desc: '最强氢卤酸，具强还原性'
    },
    HClO4: {
      id: 'HClO4', name: '高氯酸', formula: 'HClO4', formulaHtml: 'HClO<sub>4</sub>',
      category: 'acid', reagent: true, state: 'aq', M: 100.46, density: 1.67,
      color: [220, 235, 246, 0.26], soluble: true, acidType: 'strong_acid', protons: 1, ions: 41.8,
      hazard: '最强无机酸/氧化', desc: '常见无机含氧酸中酸性最强'
    },
    H3BO3: {
      id: 'H3BO3', name: '硼酸', formula: 'H3BO3', formulaHtml: 'H<sub>3</sub>BO<sub>3</sub>',
      category: 'acid', reagent: true, state: 's', M: 61.83, density: 1.435,
      color: [240, 244, 248, 0.26], solidColor: [248, 249, 250], soluble: true, acidType: 'weak_acid', pKa: 9.24, ions: 1.5,
      flameColor: ['#22c55e', '亮绿色 (B)'], desc: '白色鳞片状弱酸，焰色反应呈亮绿色'
    },
    HCOOH: {
      id: 'HCOOH', name: '甲酸 (蚁酸)', formula: 'HCOOH', formulaHtml: 'HCOOH',
      category: 'acid', reagent: true, state: 'aq', M: 46.03, density: 1.22,
      color: [222, 236, 246, 0.25], soluble: true, acidType: 'weak_acid', pKa: 3.75, ions: 8.5,
      hazard: '腐蚀', desc: '最简单羧酸，兼具醛基还原性'
    },
    SalicylicAcid: {
      id: 'SalicylicAcid', name: '水杨酸', formula: 'C7H6O3', formulaHtml: 'C<sub>7</sub>H<sub>6</sub>O<sub>3</sub>',
      category: 'acid', reagent: true, state: 's', M: 138.12, density: 1.44,
      color: [236, 240, 244, 0.25], solidColor: [248, 248, 246], soluble: true, acidType: 'weak_acid', pKa: 2.97, ions: 6.0,
      desc: '合成阿司匹林原料，遇 FeCl₃ 立即显深紫色！'
    },
    AscorbicAcid: {
      id: 'AscorbicAcid', name: '维生素 C (抗坏血酸)', formula: 'C6H8O6', formulaHtml: 'C<sub>6</sub>H<sub>8</sub>O<sub>6</sub>',
      category: 'acid', reagent: true, state: 's', M: 176.12, density: 1.65,
      color: [244, 242, 224, 0.28], solidColor: [250, 248, 236], soluble: true, acidType: 'weak_acid', pKa: 4.17, ions: 5.5,
      desc: '强生物还原剂，可瞬间使碘水、淀粉-碘和高锰酸钾褪色！'
    },

    // ==================== 扩充碱类 ====================
    LiOH: {
      id: 'LiOH', name: '氢氧化锂', formula: 'LiOH', formulaHtml: 'LiOH',
      category: 'base', reagent: true, state: 'aq', M: 23.95, density: 1.46,
      color: [218, 234, 246, 0.25], solidColor: [246, 247, 248], soluble: true, acidType: 'strong_base', protons: 1, ions: 23.5,
      flameColor: ['#dc2626', '紫红色 (Li⁺)'], hazard: '强腐蚀', desc: '航天吸收 CO₂ 常用强碱'
    },
    K2CO3: {
      id: 'K2CO3', name: '碳酸钾 (草木灰主成分)', formula: 'K2CO3', formulaHtml: 'K<sub>2</sub>CO<sub>3</sub>',
      category: 'base', reagent: true, state: 's', M: 138.21, density: 2.43,
      color: [222, 236, 246, 0.25], solidColor: [246, 247, 248], soluble: true, acidType: 'weak_base', pKa: 10.33, ions: 25.0,
      flameColor: ['#c084fc', '浅紫色 (K⁺)'], desc: '强碱性碳酸盐，遇酸释放 CO₂'
    },
    NH4HCO3: {
      id: 'NH4HCO3', name: '碳酸氢铵 (碳铵)', formula: 'NH4HCO3', formulaHtml: 'NH<sub>4</sub>HCO<sub>3</sub>',
      category: 'salt', reagent: true, state: 's', M: 79.06, density: 1.59,
      color: [224, 236, 246, 0.25], solidColor: [246, 247, 249], soluble: true, acidType: 'weak_base', pKa: 7.8, ions: 12.0,
      desc: '受热 60°C 以上即完全气化分解为 NH₃、CO₂ 和 H₂O(g)！'
    },

    // ==================== 扩充盐类（全系阳离子/阴离子与特种反应） ====================
    KBr: {
      id: 'KBr', name: '溴化钾', formula: 'KBr', formulaHtml: 'KBr',
      category: 'salt', reagent: true, state: 'aq', M: 119.0, density: 2.75,
      color: [218, 234, 246, 0.24], solidColor: [246, 246, 248], soluble: true, acidType: 'neutral', ions: 15.1,
      flameColor: ['#c084fc', '浅紫色 (K⁺)'], desc: '遇 AgNO₃ 生成淡黄色 AgBr 沉淀，遇氯水置换出橙红溴单质'
    },
    Na2S: {
      id: 'Na2S', name: '硫化钠', formula: 'Na2S', formulaHtml: 'Na<sub>2</sub>S',
      category: 'salt', reagent: true, state: 'aq', M: 78.04, density: 1.86,
      color: [242, 240, 206, 0.34], solidColor: [238, 224, 178], soluble: true, acidType: 'weak_base', pKa: 12.9, ions: 26.0,
      hazard: '腐蚀/遇酸产毒H₂S', desc: '遇 Cu²⁺/Pb²⁺/Fe²⁺ 生成黑色硫化物沉淀，遇酸放出臭鸡蛋味 H₂S'
    },
    NH4NO3: {
      id: 'NH4NO3', name: '硝酸铵 (冷敷盐)', formula: 'NH4NO3', formulaHtml: 'NH<sub>4</sub>NO<sub>3</sub>',
      category: 'salt', reagent: true, state: 's', M: 80.04, density: 1.72,
      color: [220, 236, 246, 0.24], solidColor: [247, 248, 250], soluble: true, acidType: 'weak_acid', pKa: 9.25, ions: 14.5,
      hazard: '强氧化/剧烈吸热', desc: '超强吸热溶解盐 (ΔH_sol=+25.7 kJ/mol)，加水可瞬间制冰敷！'
    },
    NH42Cr2O7: {
      id: 'NH42Cr2O7', name: '重铬酸铵 (化学火山)', formula: '(NH4)2Cr2O7', formulaHtml: '(NH<sub>4</sub>)<sub>2</sub>Cr<sub>2</sub>O<sub>7</sub>',
      category: 'salt', reagent: true, state: 's', M: 252.07, density: 2.15,
      color: [238, 102, 18, 0.94], solidColor: [238, 96, 16], soluble: true, acidType: 'weak_acid', pKa: 4.5, ions: 24.0,
      hazard: '强氧化/受热剧烈喷发', desc: '橙红色晶体，加热至 180°C 发生壮观的“化学火山”自维持分解，喷出大量翠绿 Cr₂O₃ 火山灰与火星！'
    },
    K3FeCN6: {
      id: 'K3FeCN6', name: '铁氰化钾 (赤血盐)', formula: 'K3[Fe(CN)6]', formulaHtml: 'K<sub>3</sub>[Fe(CN)<sub>6</sub>]',
      category: 'salt', reagent: true, state: 'aq', M: 329.24, density: 1.89,
      color: [224, 152, 22, 0.72], solidColor: [188, 42, 24], soluble: true, acidType: 'neutral', ions: 38.0,
      desc: '检验 Fe²⁺ 特征试剂，生成深蓝色腾氏蓝沉淀'
    },
    K2CrO4: {
      id: 'K2CrO4', name: '铬酸钾', formula: 'K2CrO4', formulaHtml: 'K<sub>2</sub>CrO<sub>4</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 194.19, density: 2.73,
      color: [248, 218, 24, 0.78], solidColor: [248, 214, 22], soluble: true, acidType: 'weak_base', pKa: 6.5, ions: 26.0,
      hazard: '氧化/有毒', desc: '柠檬黄溶液，遇酸变橙红 Cr₂O₇²⁻，遇 AgNO₃ 生砖红 Ag₂CrO₄↓'
    },
    CoCl2: {
      id: 'CoCl2', name: '氯化钴 (变色钴盐)', formula: 'CoCl2', formulaHtml: 'CoCl<sub>2</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 129.84, density: 3.36,
      color: [228, 86, 138, 0.68], solidColor: [186, 48, 108], soluble: true, acidType: 'weak_acid', pKa: 6.0, ions: 25.0,
      desc: '水合呈粉红色，加浓盐酸配位转变为深蓝色 [CoCl₄]²⁻！'
    },
    NiSO4: {
      id: 'NiSO4', name: '硫酸镍', formula: 'NiSO4', formulaHtml: 'NiSO<sub>4</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 154.75, density: 3.68,
      color: [28, 178, 118, 0.72], solidColor: [24, 168, 108], soluble: true, acidType: 'weak_acid', pKa: 5.8, ions: 23.0,
      desc: '祖母绿色镍盐溶液，遇强碱生成苹果绿 Ni(OH)₂ 沉淀'
    },
    Borax: {
      id: 'Borax', name: '硼砂 (十水四硼酸钠)', formula: 'Na2B4O7·10H2O', formulaHtml: 'Na<sub>2</sub>B<sub>4</sub>O<sub>7</sub>·10H<sub>2</sub>O',
      category: 'salt', reagent: true, state: 's', M: 381.37, density: 1.73,
      color: [224, 238, 248, 0.26], solidColor: [248, 249, 251], soluble: true, acidType: 'weak_base', pKa: 9.24, ions: 16.0,
      desc: '常用缓冲盐，可交联 PVA 生成弹性凝胶，硼砂珠试验试剂'
    },
    BaNO32: {
      id: 'BaNO32', name: '硝酸钡', formula: 'Ba(NO3)2', formulaHtml: 'Ba(NO<sub>3</sub>)<sub>2</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 261.34, density: 3.24,
      color: [220, 236, 246, 0.25], solidColor: [246, 247, 248], soluble: true, acidType: 'neutral', ions: 26.0,
      flameColor: ['#a3e635', '黄绿色 (Ba²⁺)'], hazard: '有毒', desc: '检验硫酸根，焰色呈黄绿色'
    },
    NaNO2: {
      id: 'NaNO2', name: '亚硝酸钠', formula: 'NaNO2', formulaHtml: 'NaNO<sub>2</sub>',
      category: 'salt', reagent: true, state: 's', M: 69.0, density: 2.17,
      color: [238, 240, 224, 0.28], solidColor: [244, 240, 220], soluble: true, acidType: 'weak_base', pKa: 3.3, ions: 12.2,
      hazard: '有毒/氧化性', desc: '重氮化与氧化还原两性试剂'
    },
    Na2EDTA: {
      id: 'Na2EDTA', name: 'EDTA 二钠 (络合滴定剂)', formula: 'Na2H2Y', formulaHtml: 'Na<sub>2</sub>-EDTA',
      category: 'salt', reagent: true, state: 'aq', M: 372.24, density: 1.05,
      color: [224, 236, 246, 0.24], solidColor: [248, 248, 250], soluble: true, acidType: 'weak_acid', pKa: 4.5, ions: 18.0,
      desc: '强六齿螯合剂，测定水硬度与络合金属离子'
    },
    HAuCl4: {
      id: 'HAuCl4', name: '氯金酸溶液', formula: 'HAuCl4', formulaHtml: 'HAuCl<sub>4</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 339.79, density: 1.2,
      color: [246, 204, 38, 0.65], soluble: true, acidType: 'strong_acid', protons: 1, ions: 36.0,
      desc: '与柠檬酸加热还原可合成酒红色纳米金胶体！'
    },

    // ==================== 扩充单质与卤素水 ====================
    Li: {
      id: 'Li', name: '金属锂', formula: 'Li', formulaHtml: 'Li',
      category: 'metal', reagent: true, state: 's', M: 6.94, density: 0.534,
      color: [200, 206, 214, 0.96], solidColor: [200, 206, 214], soluble: false, acidType: 'neutral', ions: 0,
      flameColor: ['#dc2626', '紫红色 (Li⁺)'], hazard: '遇水产氢', desc: '密度最小的轻金属，浮于水面平稳反应产 H₂'
    },
    Ca: {
      id: 'Ca', name: '金属钙粒', formula: 'Ca', formulaHtml: 'Ca',
      category: 'metal', reagent: true, state: 's', M: 40.08, density: 1.55,
      color: [194, 198, 204, 0.96], solidColor: [194, 198, 204], soluble: false, acidType: 'neutral', ions: 0,
      flameColor: ['#ea580c', '砖红色 (Ca²⁺)'], hazard: '遇水剧烈产氢', desc: '沉入水底剧烈冒泡产 H₂ 并生成浑浊 Ca(OH)₂'
    },
    Sn: {
      id: 'Sn', name: '金属锡粒', formula: 'Sn', formulaHtml: 'Sn',
      category: 'metal', reagent: true, state: 's', M: 118.71, density: 7.31,
      color: [206, 212, 218, 0.96], solidColor: [206, 212, 218], soluble: false, acidType: 'neutral', ions: 0,
      desc: '银白色低熔点金属，溶于盐酸产氢'
    },
    Pb: {
      id: 'Pb', name: '金属铅片', formula: 'Pb', formulaHtml: 'Pb',
      category: 'metal', reagent: true, state: 's', M: 207.2, density: 11.34,
      color: [116, 122, 134, 0.96], solidColor: [116, 122, 134], soluble: false, acidType: 'neutral', ions: 0,
      hazard: '重金属', desc: '高密度蓝灰色软金属'
    },
    P_red: {
      id: 'P_red', name: '红磷', formula: 'P', formulaHtml: 'P (红磷)',
      category: 'metal', reagent: true, state: 's', M: 30.97, density: 2.34,
      color: [152, 34, 28, 0.96], solidColor: [152, 34, 28], soluble: false, acidType: 'neutral', ions: 0,
      hazard: '易燃', desc: '暗红色粉末，受高温燃烧生成大量白烟 P₂O₅'
    },
    Br2: {
      id: 'Br2', name: '溴水 (液溴)', formula: 'Br2', formulaHtml: 'Br<sub>2</sub>',
      category: 'metal', reagent: true, state: 'aq', M: 159.81, density: 3.12,
      color: [208, 76, 16, 0.80], soluble: true, acidType: 'neutral', ions: 0.4,
      hazard: '剧毒/强腐蚀', desc: '深橙红色卤素水，可氧化 KI 置换碘单质、与苯酚生白色沉淀'
    },
    Cl2_aq: {
      id: 'Cl2_aq', name: '饱和氯水', formula: 'Cl2(aq)', formulaHtml: 'Cl<sub>2</sub>(aq)',
      category: 'metal', reagent: true, state: 'aq', M: 70.91, density: 1.02,
      color: [198, 224, 96, 0.45], soluble: true, acidType: 'weak_acid', pKa: 3.5, ions: 4.5,
      hazard: '氧化/刺激', desc: '浅黄绿色氯水溶液，可置换 KBr 中的溴和 KI 中的碘'
    },

    // ==================== 扩充氧化物 ====================
    MgO: {
      id: 'MgO', name: '氧化镁', formula: 'MgO', formulaHtml: 'MgO',
      category: 'oxide', reagent: true, state: 's', M: 40.30, density: 3.58,
      color: [246, 247, 249, 0.96], solidColor: [246, 247, 249], soluble: false, acidType: 'neutral', ions: 0,
      desc: '白色碱性耐火氧化物，溶于酸放热'
    },
    ZnO: {
      id: 'ZnO', name: '氧化锌', formula: 'ZnO', formulaHtml: 'ZnO',
      category: 'oxide', reagent: true, state: 's', M: 81.38, density: 5.61,
      color: [246, 246, 242, 0.96], solidColor: [246, 246, 242], soluble: false, acidType: 'neutral', ions: 0,
      desc: '白色两性氧化物，既溶于酸又溶于强碱'
    },
    Al2O3: {
      id: 'Al2O3', name: '氧化铝', formula: 'Al2O3', formulaHtml: 'Al<sub>2</sub>O<sub>3</sub>',
      category: 'oxide', reagent: true, state: 's', M: 101.96, density: 3.95,
      color: [244, 245, 248, 0.96], solidColor: [244, 245, 248], soluble: false, acidType: 'neutral', ions: 0,
      desc: '两性刚玉主成分，耐高温'
    },
    SiO2: {
      id: 'SiO2', name: '二氧化硅 (石英砂)', formula: 'SiO2', formulaHtml: 'SiO<sub>2</sub>',
      category: 'oxide', reagent: true, state: 's', M: 60.08, density: 2.65,
      color: [232, 226, 212, 0.96], solidColor: [232, 226, 212], soluble: false, acidType: 'neutral', ions: 0,
      desc: '化学性质极稳定，仅与氢氟酸 HF 剧烈反应'
    },
    P2O5: {
      id: 'P2O5', name: '五氧化二磷', formula: 'P2O5', formulaHtml: 'P<sub>2</sub>O<sub>5</sub>',
      category: 'oxide', reagent: true, state: 's', M: 141.94, density: 2.39,
      color: [248, 249, 251, 0.96], solidColor: [248, 249, 251], soluble: false, acidType: 'neutral', ions: 0,
      hazard: '剧烈吸水放热', desc: '超强干燥剂，遇水剧烈放热生成磷酸 H₃PO₄'
    },
    HgO: {
      id: 'HgO', name: '氧化汞 (红汞粉)', formula: 'HgO', formulaHtml: 'HgO',
      category: 'oxide', reagent: true, state: 's', M: 216.59, density: 11.14,
      color: [212, 62, 28, 0.96], solidColor: [212, 62, 28], soluble: false, acidType: 'neutral', ions: 0,
      hazard: '剧毒', desc: '拉瓦锡发现氧气的经典红色固体，高温分解生成银白液态汞与 O₂'
    },

    // ==================== 扩充有机试剂与生化显色指示剂 ====================
    Sucrose: {
      id: 'Sucrose', name: '蔗糖 (白砂糖)', formula: 'C12H22O11', formulaHtml: 'C<sub>12</sub>H<sub>22</sub>O<sub>11</sub>',
      category: 'organic', reagent: true, state: 's', M: 342.30, density: 1.59,
      color: [242, 244, 246, 0.25], solidColor: [248, 248, 246], soluble: true, acidType: 'neutral', ions: 0,
      desc: '遇浓硫酸发生经典“黑面包”脱水炭化反应，膨胀生成多孔黑炭并冒白雾！'
    },
    Phenol: {
      id: 'Phenol', name: '苯酚溶液 (石炭酸)', formula: 'C6H5OH', formulaHtml: 'C<sub>6</sub>H<sub>5</sub>OH',
      category: 'organic', reagent: true, state: 'aq', M: 94.11, density: 1.07,
      color: [236, 224, 232, 0.30], soluble: true, acidType: 'weak_acid', pKa: 9.95, ions: 0.4,
      hazard: '有毒/腐蚀', desc: '遇 FeCl₃ 立刻显蓝紫色，遇浓溴水生成白色三溴苯酚沉淀！'
    },
    Urea: {
      id: 'Urea', name: '尿素', formula: 'CO(NH2)2', formulaHtml: 'CO(NH<sub>2</sub>)<sub>2</sub>',
      category: 'organic', reagent: true, state: 's', M: 60.06, density: 1.32,
      color: [228, 238, 246, 0.24], solidColor: [248, 249, 250], soluble: true, acidType: 'neutral', ions: 0.01,
      desc: '溶于水明显吸热，重要含氮有机化合物'
    },
    Acetaldehyde: {
      id: 'Acetaldehyde', name: '乙醛溶液', formula: 'CH3CHO', formulaHtml: 'CH<sub>3</sub>CHO',
      category: 'organic', reagent: true, state: 'aq', M: 44.05, density: 0.784,
      color: [226, 238, 246, 0.24], soluble: true, acidType: 'neutral', ions: 0.01,
      boilingPoint: 20.2, hazard: '易燃', desc: '与新制 Cu(OH)₂ 共热生成砖红色 Cu₂O 沉淀'
    },
    Luminol: {
      id: 'Luminol', name: '鲁米诺 (化学发光剂)', formula: 'C8H7N3O2', formulaHtml: 'C<sub>8</sub>H<sub>7</sub>N<sub>3</sub>O<sub>2</sub> (鲁米诺)',
      category: 'indicator', reagent: true, state: 'aq', M: 177.16, density: 1.02,
      color: [220, 238, 248, 0.30], soluble: true, acidType: 'weak_acid', pKa: 6.7, ions: 0.2,
      desc: '在碱性溶液中遇 H₂O₂ 和铁离子催化发出绚丽冷蓝荧光！'
    },
    MethyleneBlue: {
      id: 'MethyleneBlue', name: '亚甲基蓝 (氧化还原指示剂)', formula: 'C16H18ClN3S', formulaHtml: '亚甲基蓝 (MB)',
      category: 'indicator', reagent: true, state: 'aq', M: 319.85, density: 1.0,
      color: [16, 78, 214, 0.85], soluble: true, acidType: 'neutral', ions: 0.4,
      desc: '深蓝色氧化还原指示剂，“蓝瓶子”实验核心试剂'
    },
    MethylRed: {
      id: 'MethylRed', name: '甲基红指示剂', formula: 'C15H15N3O2', formulaHtml: '甲基红 (MR)',
      category: 'indicator', reagent: true, state: 'aq', M: 269.3, density: 1.0,
      color: [226, 52, 42, 0.65], soluble: true, acidType: 'neutral', ions: 0.02,
      desc: '变色范围 pH 4.4(红) ~ 6.2(黄)',
      indicator: function (ph) {
        if (ph <= 4.4) return [218, 34, 48, 0.74];
        if (ph >= 6.2) return [248, 206, 22, 0.66];
        return [242, 118, 26, 0.70];
      }
    },
    CongoRed: {
      id: 'CongoRed', name: '刚果红指示剂', formula: 'C32H22N6Na2O6S2', formulaHtml: '刚果红',
      category: 'indicator', reagent: true, state: 'aq', M: 696.66, density: 1.0,
      color: [216, 44, 36, 0.72], soluble: true, acidType: 'neutral', ions: 0.05,
      desc: '强酸呈蓝紫色 (pH<3.0)，中性及碱性呈鲜红色 (pH>5.2)',
      indicator: function (ph) {
        if (ph <= 3.0) return [52, 62, 188, 0.76];
        if (ph >= 5.2) return [218, 42, 36, 0.74];
        return [138, 48, 124, 0.72];
      }
    },
    Protein: {
      id: 'Protein', name: '蛋白质溶液 (鸡蛋白)', formula: 'Protein', formulaHtml: '蛋白质 (肽链)',
      category: 'organic', reagent: true, state: 'aq', M: 1000.0, density: 1.03,
      color: [246, 242, 218, 0.42], soluble: true, acidType: 'neutral', ions: 0.2,
      desc: '双缩脲反应：遇 NaOH + CuSO₄ 呈现特征紫红色！'
    },

    // ==================== 新增反应特种产物 ====================
    AgBr: {
      id: 'AgBr', name: '溴化银沉淀', formula: 'AgBr', formulaHtml: 'AgBr',
      category: 'product', reagent: false, state: 's', M: 187.77, density: 6.47,
      color: [244, 236, 152, 0.96], solidColor: [244, 236, 152], soluble: false, acidType: 'neutral', ions: 0
    },
    Ag2CrO4: {
      id: 'Ag2CrO4', name: '铬酸银 (砖红沉淀)', formula: 'Ag2CrO4', formulaHtml: 'Ag<sub>2</sub>CrO<sub>4</sub>',
      category: 'product', reagent: false, state: 's', M: 331.73, density: 5.63,
      color: [184, 36, 28, 0.96], solidColor: [184, 36, 28], soluble: false, acidType: 'neutral', ions: 0
    },
    CuS: {
      id: 'CuS', name: '硫化铜 (黑色沉淀)', formula: 'CuS', formulaHtml: 'CuS',
      category: 'product', reagent: false, state: 's', M: 95.61, density: 4.76,
      color: [24, 28, 34, 0.98], solidColor: [24, 28, 34], soluble: false, acidType: 'neutral', ions: 0
    },
    PbS: {
      id: 'PbS', name: '硫化铅 (黑色沉淀)', formula: 'PbS', formulaHtml: 'PbS',
      category: 'product', reagent: false, state: 's', M: 239.3, density: 7.6,
      color: [28, 30, 36, 0.98], solidColor: [28, 30, 36], soluble: false, acidType: 'neutral', ions: 0
    },
    Cr2O3: {
      id: 'Cr2O3', name: '三氧化二铬 (翠绿火山灰)', formula: 'Cr2O3', formulaHtml: 'Cr<sub>2</sub>O<sub>3</sub>',
      category: 'product', reagent: false, state: 's', M: 151.99, density: 5.22,
      color: [32, 128, 64, 0.98], solidColor: [32, 128, 64], soluble: false, acidType: 'neutral', ions: 0
    },
    NiOH2: {
      id: 'NiOH2', name: '氢氧化镍 (苹果绿沉淀)', formula: 'Ni(OH)2', formulaHtml: 'Ni(OH)<sub>2</sub>',
      category: 'product', reagent: false, state: 's', M: 92.71, density: 4.1,
      color: [72, 206, 124, 0.96], solidColor: [72, 206, 124], soluble: false, acidType: 'neutral', ions: 0
    },
    TurnbullBlue: {
      id: 'TurnbullBlue', name: '腾氏蓝沉淀', formula: 'Fe3[Fe(CN)6]2', formulaHtml: 'Fe<sub>3</sub>[Fe(CN)<sub>6</sub>]<sub>2</sub>',
      category: 'product', reagent: false, state: 's', M: 591.45, density: 1.85,
      color: [14, 52, 152, 0.96], solidColor: [14, 52, 152], soluble: false, acidType: 'neutral', ions: 0
    },
    FePhenolComplex: {
      id: 'FePhenolComplex', name: '苯酚铁紫色络合物', formula: '[Fe(OC6H5)6]3-', formulaHtml: '[Fe(OC<sub>6</sub>H<sub>5</sub>)<sub>6</sub>]<sup>3−</sup>',
      category: 'product', reagent: false, state: 'aq', M: 614.5, density: 1.1,
      color: [118, 24, 168, 0.90], soluble: true, acidType: 'neutral', ions: 12.0
    },
    Tribromophenol: {
      id: 'Tribromophenol', name: '2,4,6-三溴苯酚沉淀', formula: 'C6H2Br3OH', formulaHtml: 'C<sub>6</sub>H<sub>2</sub>Br<sub>3</sub>OH',
      category: 'product', reagent: false, state: 's', M: 330.8, density: 2.55,
      color: [248, 246, 242, 0.96], solidColor: [248, 246, 242], soluble: false, acidType: 'neutral', ions: 0
    },
    CoCl4Complex: {
      id: 'CoCl4Complex', name: '四氯合钴(II) 蓝色络合物', formula: 'H2[CoCl4]', formulaHtml: '[CoCl<sub>4</sub>]<sup>2−</sup>',
      category: 'product', reagent: false, state: 'aq', M: 202.7, density: 1.2,
      color: [18, 62, 214, 0.88], soluble: true, acidType: 'strong_acid', protons: 2, ions: 32.0
    },
    NanoGold: {
      id: 'NanoGold', name: '纳米金红宝石胶体', formula: 'Au (胶体)', formulaHtml: 'Au (纳米金)',
      category: 'product', reagent: false, state: 'aq', M: 196.97, density: 1.05,
      color: [186, 18, 56, 0.86], soluble: true, acidType: 'neutral', ions: 2.0
    },
    BiuretPurple: {
      id: 'BiuretPurple', name: '双缩脲紫红络合物', formula: 'Cu-Peptide', formulaHtml: 'Cu-多肽络合物',
      category: 'product', reagent: false, state: 'aq', M: 400.0, density: 1.06,
      color: [148, 36, 174, 0.84], soluble: true, acidType: 'weak_base', pKa: 10.0, ions: 8.0
    },
    LuminolGlow: {
      id: 'LuminolGlow', name: '氨基邻苯二甲酸 (荧光态)', formula: '3-APA*', formulaHtml: '3-APA* (冷蓝荧光)',
      category: 'product', reagent: false, state: 'aq', M: 181.15, density: 1.04,
      color: [28, 198, 255, 0.92], soluble: true, acidType: 'weak_base', pKa: 9.0, ions: 6.0
    },
    Hg: {
      id: 'Hg', name: '液态金属汞 (水银)', formula: 'Hg', formulaHtml: 'Hg (l)',
      category: 'product', reagent: false, state: 's', M: 200.59, density: 13.53,
      color: [214, 222, 232, 0.98], solidColor: [214, 222, 232], soluble: false, acidType: 'neutral', ions: 0
    },
    H2S: {
      id: 'H2S', name: '硫化氢 (臭鸡蛋气味)', formula: 'H2S', formulaHtml: 'H<sub>2</sub>S',
      category: 'product', reagent: false, state: 'g', M: 34.08, density: 0.0014,
      color: [216, 224, 194, 0.45], gasColor: [216, 224, 194], soluble: false, acidType: 'neutral', ions: 0
    },
    N2: {
      id: 'N2', name: '氮气', formula: 'N2', formulaHtml: 'N<sub>2</sub>',
      category: 'product', reagent: false, state: 'g', M: 28.01, density: 0.0012,
      color: [228, 236, 244, 0.3], gasColor: [228, 236, 244], soluble: false, acidType: 'neutral', ions: 0
    },
    SiF4: {
      id: 'SiF4', name: '四氟化硅气体', formula: 'SiF4', formulaHtml: 'SiF<sub>4</sub>',
      category: 'product', reagent: false, state: 'g', M: 104.08, density: 0.0046,
      color: [228, 236, 242, 0.45], gasColor: [228, 236, 242], soluble: false, acidType: 'neutral', ions: 0
    },

    // ==================== 反应产物（沉淀、络合物、盐与气体） ====================
    AgCl: {
      id: 'AgCl', name: '氯化银沉淀', formula: 'AgCl', formulaHtml: 'AgCl',
      category: 'product', reagent: false, state: 's', M: 143.32, density: 5.56,
      color: [248, 250, 252, 0.96], solidColor: [246, 248, 252], soluble: false, acidType: 'neutral', ions: 0
    },
    AgI: {
      id: 'AgI', name: '碘化银沉淀', formula: 'AgI', formulaHtml: 'AgI',
      category: 'product', reagent: false, state: 's', M: 234.77, density: 5.68,
      color: [244, 224, 92, 0.96], solidColor: [244, 224, 92], soluble: false, acidType: 'neutral', ions: 0
    },
    PbI2: {
      id: 'PbI2', name: '碘化铅 (黄金雨)', formula: 'PbI2', formulaHtml: 'PbI<sub>2</sub>',
      category: 'product', reagent: false, state: 's', M: 461.01, density: 6.16,
      color: [246, 200, 18, 0.98], solidColor: [248, 202, 20], soluble: false, acidType: 'neutral', ions: 0
    },
    BaSO4: {
      id: 'BaSO4', name: '硫酸钡沉淀', formula: 'BaSO4', formulaHtml: 'BaSO<sub>4</sub>',
      category: 'product', reagent: false, state: 's', M: 233.39, density: 4.49,
      color: [248, 250, 252, 0.98], solidColor: [248, 250, 252], soluble: false, acidType: 'neutral', ions: 0
    },
    BaCO3: {
      id: 'BaCO3', name: '碳酸钡沉淀', formula: 'BaCO3', formulaHtml: 'BaCO<sub>3</sub>',
      category: 'product', reagent: false, state: 's', M: 197.34, density: 4.29,
      color: [246, 247, 248, 0.96], solidColor: [246, 247, 248], soluble: false, acidType: 'neutral', ions: 0
    },
    CuOH2: {
      id: 'CuOH2', name: '氢氧化铜沉淀', formula: 'Cu(OH)2', formulaHtml: 'Cu(OH)<sub>2</sub>',
      category: 'product', reagent: false, state: 's', M: 97.56, density: 3.37,
      color: [42, 162, 238, 0.94], solidColor: [42, 162, 238], soluble: false, acidType: 'neutral', ions: 0
    },
    Cu2O: {
      id: 'Cu2O', name: '氧化亚铜 (砖红沉淀)', formula: 'Cu2O', formulaHtml: 'Cu<sub>2</sub>O',
      category: 'product', reagent: false, state: 's', M: 143.09, density: 6.0,
      color: [196, 62, 34, 0.96], solidColor: [196, 62, 34], soluble: false, acidType: 'neutral', ions: 0
    },
    FeOH3: {
      id: 'FeOH3', name: '氢氧化铁沉淀', formula: 'Fe(OH)3', formulaHtml: 'Fe(OH)<sub>3</sub>',
      category: 'product', reagent: false, state: 's', M: 106.87, density: 3.4,
      color: [148, 56, 24, 0.96], solidColor: [148, 56, 24], soluble: false, acidType: 'neutral', ions: 0
    },
    FeOH2: {
      id: 'FeOH2', name: '氢氧化亚铁沉淀', formula: 'Fe(OH)2', formulaHtml: 'Fe(OH)<sub>2</sub>',
      category: 'product', reagent: false, state: 's', M: 89.86, density: 3.4,
      color: [152, 178, 156, 0.94], solidColor: [152, 178, 156], soluble: false, acidType: 'neutral', ions: 0
    },
    MgOH2: {
      id: 'MgOH2', name: '氢氧化镁沉淀', formula: 'Mg(OH)2', formulaHtml: 'Mg(OH)<sub>2</sub>',
      category: 'product', reagent: false, state: 's', M: 58.32, density: 2.34,
      color: [244, 246, 248, 0.96], solidColor: [244, 246, 248], soluble: false, acidType: 'neutral', ions: 0
    },
    AlOH3: {
      id: 'AlOH3', name: '氢氧化铝沉淀', formula: 'Al(OH)3', formulaHtml: 'Al(OH)<sub>3</sub>',
      category: 'product', reagent: false, state: 's', M: 78.00, density: 2.42,
      color: [240, 244, 248, 0.92], solidColor: [240, 244, 248], soluble: false, acidType: 'neutral', ions: 0
    },
    FeSCN3: {
      id: 'FeSCN3', name: '硫氰化铁 (血红络合物)', formula: 'Fe(SCN)3', formulaHtml: 'Fe(SCN)<sub>3</sub>',
      category: 'product', reagent: false, state: 'aq', M: 230.09, density: 1.15,
      color: [168, 16, 22, 0.90], soluble: true, acidType: 'neutral', ions: 14.0
    },
    PrussianBlue: {
      id: 'PrussianBlue', name: '普鲁士蓝沉淀', formula: 'Fe4[Fe(CN)6]3', formulaHtml: 'Fe<sub>4</sub>[Fe(CN)<sub>6</sub>]<sub>3</sub>',
      category: 'product', reagent: false, state: 's', M: 859.23, density: 1.80,
      color: [16, 46, 128, 0.96], solidColor: [16, 46, 128], soluble: false, acidType: 'neutral', ions: 0
    },
    CuNH34SO4: {
      id: 'CuNH34SO4', name: '硫酸四氨合铜', formula: '[Cu(NH3)4]SO4', formulaHtml: '[Cu(NH<sub>3</sub>)<sub>4</sub>]SO<sub>4</sub>',
      category: 'product', reagent: false, state: 'aq', M: 227.73, density: 1.25,
      color: [18, 42, 186, 0.88], soluble: true, acidType: 'weak_base', pKa: 9.0, ions: 24.0
    },
    StarchI2: {
      id: 'StarchI2', name: '淀粉-碘深蓝络合物', formula: 'Starch·I2', formulaHtml: '淀粉·I<sub>2</sub>',
      category: 'product', reagent: false, state: 'aq', M: 415.9, density: 1.05,
      color: [24, 34, 124, 0.90], soluble: true, acidType: 'neutral', ions: 0.2
    },
    NaNO3: {
      id: 'NaNO3', name: '硝酸钠', formula: 'NaNO3', formulaHtml: 'NaNO<sub>3</sub>',
      category: 'product', reagent: false, state: 'aq', M: 84.99, density: 2.26,
      color: [218, 234, 246, 0.24], soluble: true, acidType: 'neutral', ions: 12.1
    },
    KNO3: {
      id: 'KNO3', name: '硝酸钾 (火硝)', formula: 'KNO3', formulaHtml: 'KNO<sub>3</sub>',
      category: 'salt', reagent: true, state: 's', M: 101.1, density: 2.11,
      color: [218, 234, 246, 0.24], solidColor: [246, 247, 250], soluble: true, acidType: 'neutral', ions: 14.5,
      flameColor: ['#c084fc', '浅紫色 (K⁺)'], hazard: '强氧化', desc: '强吸热溶解盐，高温强氧化剂'
    },
    K2SO4: {
      id: 'K2SO4', name: '硫酸钾', formula: 'K2SO4', formulaHtml: 'K<sub>2</sub>SO<sub>4</sub>',
      category: 'product', reagent: false, state: 'aq', M: 174.26, density: 2.66,
      color: [218, 234, 246, 0.24], soluble: true, acidType: 'neutral', ions: 28.0
    },
    CH3COONa: {
      id: 'CH3COONa', name: '乙酸钠', formula: 'CH3COONa', formulaHtml: 'CH<sub>3</sub>COONa',
      category: 'product', reagent: false, state: 'aq', M: 82.03, density: 1.53,
      color: [220, 236, 246, 0.24], soluble: true, acidType: 'weak_base', pKa: 8.8, ions: 9.1
    },
    CuNO32: {
      id: 'CuNO32', name: '硝酸铜', formula: 'Cu(NO3)2', formulaHtml: 'Cu(NO<sub>3</sub>)<sub>2</sub>',
      category: 'product', reagent: false, state: 'aq', M: 187.56, density: 2.32,
      color: [16, 148, 212, 0.68], soluble: true, acidType: 'weak_acid', pKa: 5.5, ions: 25.0
    },
    CuCl2: {
      id: 'CuCl2', name: '氯化铜', formula: 'CuCl2', formulaHtml: 'CuCl<sub>2</sub>',
      category: 'salt', reagent: true, state: 'aq', M: 134.45, density: 3.39,
      color: [14, 168, 148, 0.72], solidColor: [14, 152, 128], soluble: true, acidType: 'weak_acid', pKa: 5.5, ions: 26.0,
      flameColor: ['#22c55e', '翠绿色 (Cu²⁺)'], desc: '蓝绿色铜盐溶液，浓溶液偏绿，稀溶液偏蓝'
    },
    ZnCl2: {
      id: 'ZnCl2', name: '氯化锌', formula: 'ZnCl2', formulaHtml: 'ZnCl<sub>2</sub>',
      category: 'product', reagent: false, state: 'aq', M: 136.3, density: 2.91,
      color: [218, 234, 246, 0.25], soluble: true, acidType: 'weak_acid', pKa: 6.0, ions: 25.0
    },
    ZnSO4: {
      id: 'ZnSO4', name: '硫酸锌', formula: 'ZnSO4', formulaHtml: 'ZnSO<sub>4</sub>',
      category: 'product', reagent: false, state: 'aq', M: 161.47, density: 3.54,
      color: [218, 234, 246, 0.25], soluble: true, acidType: 'weak_acid', pKa: 6.0, ions: 24.0
    },
    MgCl2: {
      id: 'MgCl2', name: '氯化镁', formula: 'MgCl2', formulaHtml: 'MgCl<sub>2</sub>',
      category: 'product', reagent: false, state: 'aq', M: 95.21, density: 2.32,
      color: [218, 234, 246, 0.25], soluble: true, acidType: 'neutral', ions: 25.0
    },
    FeCl2: {
      id: 'FeCl2', name: '氯化亚铁', formula: 'FeCl2', formulaHtml: 'FeCl<sub>2</sub>',
      category: 'product', reagent: false, state: 'aq', M: 126.75, density: 3.16,
      color: [120, 212, 156, 0.52], soluble: true, acidType: 'weak_acid', pKa: 5.8, ions: 25.0
    },
    MnSO4: {
      id: 'MnSO4', name: '硫酸锰', formula: 'MnSO4', formulaHtml: 'MnSO<sub>4</sub>',
      category: 'product', reagent: false, state: 'aq', M: 151.0, density: 3.25,
      color: [244, 224, 232, 0.28], soluble: true, acidType: 'neutral', ions: 22.0
    },
    Fe2SO43: {
      id: 'Fe2SO43', name: '硫酸铁', formula: 'Fe2(SO4)3', formulaHtml: 'Fe<sub>2</sub>(SO<sub>4</sub>)<sub>3</sub>',
      category: 'product', reagent: false, state: 'aq', M: 399.88, density: 3.1,
      color: [212, 152, 34, 0.62], soluble: true, acidType: 'weak_acid', pKa: 3.2, ions: 42.0
    },
    K2MnO4: {
      id: 'K2MnO4', name: '锰酸钾', formula: 'K2MnO4', formulaHtml: 'K<sub>2</sub>MnO<sub>4</sub>',
      category: 'product', reagent: false, state: 's', M: 197.13, density: 2.7,
      color: [22, 118, 68, 0.90], solidColor: [22, 118, 68], soluble: true, acidType: 'neutral', ions: 24.0
    },
    NaAlO2: {
      id: 'NaAlO2', name: '偏铝酸钠', formula: 'NaAlO2', formulaHtml: 'NaAlO<sub>2</sub>',
      category: 'product', reagent: false, state: 'aq', M: 81.97, density: 1.5,
      color: [220, 236, 246, 0.26], soluble: true, acidType: 'weak_base', pKa: 10.5, ions: 16.0
    },
    Ag: {
      id: 'Ag', name: '单质银', formula: 'Ag', formulaHtml: 'Ag',
      category: 'product', reagent: false, state: 's', M: 107.87, density: 10.49,
      color: [222, 228, 235, 0.98], solidColor: [222, 228, 235], soluble: false, acidType: 'neutral', ions: 0
    },
    Cr2SO43: {
      id: 'Cr2SO43', name: '硫酸铬(III)', formula: 'Cr2(SO4)3', formulaHtml: 'Cr<sub>2</sub>(SO<sub>4</sub>)<sub>3</sub>',
      category: 'product', reagent: false, state: 'aq', M: 392.18, density: 3.01,
      color: [24, 138, 92, 0.72], soluble: true, acidType: 'weak_acid', pKa: 4.5, ions: 36.0
    },
    Na2S4O6: {
      id: 'Na2S4O6', name: '连四硫酸钠', formula: 'Na2S4O6', formulaHtml: 'Na<sub>2</sub>S<sub>4</sub>O<sub>6</sub>',
      category: 'product', reagent: false, state: 'aq', M: 270.24, density: 2.1,
      color: [220, 236, 246, 0.24], soluble: true, acidType: 'neutral', ions: 24.0
    },
    NaI: {
      id: 'NaI', name: '碘化钠', formula: 'NaI', formulaHtml: 'NaI',
      category: 'product', reagent: false, state: 'aq', M: 149.89, density: 3.67,
      color: [220, 236, 246, 0.24], soluble: true, acidType: 'neutral', ions: 13.0
    },
    GluconicAcid: {
      id: 'GluconicAcid', name: '葡萄糖酸钠', formula: 'C6H11O7Na', formulaHtml: 'C<sub>6</sub>H<sub>11</sub>O<sub>7</sub>Na',
      category: 'product', reagent: false, state: 'aq', M: 218.14, density: 1.2,
      color: [232, 238, 242, 0.26], soluble: true, acidType: 'neutral', ions: 8.0
    },
    NH42SO4: {
      id: 'NH42SO4', name: '硫酸铵', formula: '(NH4)2SO4', formulaHtml: '(NH<sub>4</sub>)<sub>2</sub>SO<sub>4</sub>',
      category: 'product', reagent: false, state: 'aq', M: 132.14, density: 1.77,
      color: [220, 236, 246, 0.24], soluble: true, acidType: 'weak_acid', pKa: 9.25, ions: 28.0
    },
    CaSO4: {
      id: 'CaSO4', name: '硫酸钙 (微溶)', formula: 'CaSO4', formulaHtml: 'CaSO<sub>4</sub>',
      category: 'product', reagent: false, state: 's', M: 136.14, density: 2.96,
      color: [244, 244, 244, 0.92], solidColor: [244, 244, 244], soluble: false, acidType: 'neutral', ions: 2.0
    },
    Na3PO4: {
      id: 'Na3PO4', name: '磷酸钠', formula: 'Na3PO4', formulaHtml: 'Na<sub>3</sub>PO<sub>4</sub>',
      category: 'product', reagent: false, state: 'aq', M: 163.94, density: 2.54,
      color: [220, 236, 246, 0.25], soluble: true, acidType: 'weak_base', pKa: 12.3, ions: 34.0
    },
    CuSO4_anhydrous: {
      id: 'CuSO4_anhydrous', name: '无水硫酸铜', formula: 'CuSO4(无水)', formulaHtml: 'CuSO<sub>4</sub>(白)',
      category: 'product', reagent: false, state: 's', M: 159.61, density: 3.60,
      color: [244, 246, 248, 0.96], solidColor: [244, 246, 248], soluble: true, acidType: 'neutral', ions: 0
    },

    // ==================== 气体产物 ====================
    H2: {
      id: 'H2', name: '氢气', formula: 'H2', formulaHtml: 'H<sub>2</sub>',
      category: 'product', reagent: false, state: 'g', M: 2.016, density: 0.00009,
      color: [220, 240, 255, 0.3], gasColor: [225, 240, 255], soluble: false, acidType: 'neutral', ions: 0
    },
    O2: {
      id: 'O2', name: '氧气', formula: 'O2', formulaHtml: 'O<sub>2</sub>',
      category: 'product', reagent: false, state: 'g', M: 31.998, density: 0.0014,
      color: [210, 238, 255, 0.3], gasColor: [215, 242, 255], soluble: false, acidType: 'neutral', ions: 0
    },
    CO2: {
      id: 'CO2', name: '二氧化碳', formula: 'CO2', formulaHtml: 'CO<sub>2</sub>',
      category: 'product', reagent: false, state: 'g', M: 44.01, density: 0.00198,
      color: [228, 235, 242, 0.3], gasColor: [232, 236, 242], soluble: false, acidType: 'neutral', ions: 0
    },
    NO2: {
      id: 'NO2', name: '二氧化氮 (红棕色)', formula: 'NO2', formulaHtml: 'NO<sub>2</sub>',
      category: 'product', reagent: false, state: 'g', M: 46.005, density: 0.002,
      color: [186, 72, 24, 0.72], gasColor: [188, 74, 26], soluble: false, acidType: 'neutral', ions: 0
    },
    Cl2: {
      id: 'Cl2', name: '氯气 (黄绿色有毒)', formula: 'Cl2', formulaHtml: 'Cl<sub>2</sub>',
      category: 'product', reagent: false, state: 'g', M: 70.906, density: 0.0032,
      color: [180, 212, 64, 0.65], gasColor: [182, 216, 68], soluble: false, acidType: 'neutral', ions: 0
    },
    SO2: {
      id: 'SO2', name: '二氧化硫', formula: 'SO2', formulaHtml: 'SO<sub>2</sub>',
      category: 'product', reagent: false, state: 'g', M: 64.066, density: 0.0029,
      color: [225, 228, 214, 0.45], gasColor: [226, 228, 212], soluble: false, acidType: 'neutral', ions: 0
    },
    NH3: {
      id: 'NH3', name: '氨气', formula: 'NH3', formulaHtml: 'NH<sub>3</sub>',
      category: 'product', reagent: false, state: 'g', M: 17.031, density: 0.00077,
      color: [224, 240, 248, 0.35], gasColor: [224, 240, 248], soluble: false, acidType: 'neutral', ions: 0
    },
    H2O_g: {
      id: 'H2O_g', name: '水蒸气', formula: 'H2O(g)', formulaHtml: 'H<sub>2</sub>O(g)',
      category: 'product', reagent: false, state: 'g', M: 18.015, density: 0.0008,
      color: [238, 242, 248, 0.42], gasColor: [238, 242, 248], soluble: false, acidType: 'neutral', ions: 0
    }
  };

  /**
   * 完整 1-118 号元素周期表数据 [原子序数, 符号, 中文名, 相对原子质量, 周期行(1-10), 族列(1-18), 分类, 常见化合价]
   */
  const ELEMENTS = [
    [1,'H','氢',1.008,1,1,'nonmetal','+1, -1'],[2,'He','氦',4.0026,1,18,'noble','0'],
    [3,'Li','锂',6.94,2,1,'alkali','+1'],[4,'Be','铍',9.0122,2,2,'alkaline','+2'],
    [5,'B','硼',10.81,2,13,'metalloid','+3'],[6,'C','碳',12.011,2,14,'nonmetal','+4, +2, -4'],
    [7,'N','氮',14.007,2,15,'nonmetal','-3, +3, +5'],[8,'O','氧',15.999,2,16,'nonmetal','-2, -1'],
    [9,'F','氟',18.998,2,17,'halogen','-1'],[10,'Ne','氖',20.180,2,18,'noble','0'],
    [11,'Na','钠',22.990,3,1,'alkali','+1'],[12,'Mg','镁',24.305,3,2,'alkaline','+2'],
    [13,'Al','铝',26.982,3,13,'post','+3'],[14,'Si','硅',28.085,3,14,'metalloid','+4, -4'],
    [15,'P','磷',30.974,3,15,'nonmetal','-3, +3, +5'],[16,'S','硫',32.06,3,16,'nonmetal','-2, +4, +6'],
    [17,'Cl','氯',35.45,3,17,'halogen','-1, +1, +5, +7'],[18,'Ar','氩',39.948,3,18,'noble','0'],
    [19,'K','钾',39.098,4,1,'alkali','+1'],[20,'Ca','钙',40.078,4,2,'alkaline','+2'],
    [21,'Sc','钪',44.956,4,3,'transition','+3'],[22,'Ti','钛',47.867,4,4,'transition','+4, +3'],
    [23,'V','钒',50.942,4,5,'transition','+5, +4, +3'],[24,'Cr','铬',51.996,4,6,'transition','+3, +6'],
    [25,'Mn','锰',54.938,4,7,'transition','+2, +4, +7'],[26,'Fe','铁',55.845,4,8,'transition','+2, +3'],
    [27,'Co','钴',58.933,4,9,'transition','+2, +3'],[28,'Ni','镍',58.693,4,10,'transition','+2'],
    [29,'Cu','铜',63.546,4,11,'transition','+1, +2'],[30,'Zn','锌',65.38,4,12,'transition','+2'],
    [31,'Ga','镓',69.723,4,13,'post','+3'],[32,'Ge','锗',72.630,4,14,'metalloid','+4, +2'],
    [33,'As','砷',74.922,4,15,'metalloid','-3, +3, +5'],[34,'Se','硒',78.971,4,16,'nonmetal','-2, +4, +6'],
    [35,'Br','溴',79.904,4,17,'halogen','-1, +1, +5'],[36,'Kr','氪',83.798,4,18,'noble','0'],
    [37,'Rb','铷',85.468,5,1,'alkali','+1'],[38,'Sr','锶',87.62,5,2,'alkaline','+2'],
    [39,'Y','钇',88.906,5,3,'transition','+3'],[40,'Zr','锆',91.224,5,4,'transition','+4'],
    [41,'Nb','铌',92.906,5,5,'transition','+5'],[42,'Mo','钼',95.95,5,6,'transition','+6, +4'],
    [43,'Tc','锝',98,5,7,'transition','+7, +4'],[44,'Ru','钌',101.07,5,8,'transition','+3, +4'],
    [45,'Rh','铑',102.91,5,9,'transition','+3'],[46,'Pd','钯',106.42,5,10,'transition','+2, +4'],
    [47,'Ag','银',107.87,5,11,'transition','+1'],[48,'Cd','镉',112.41,5,12,'transition','+2'],
    [49,'In','铟',114.82,5,13,'post','+3'],[50,'Sn','锡',118.71,5,14,'post','+2, +4'],
    [51,'Sb','锑',121.76,5,15,'metalloid','+3, +5'],[52,'Te','碲',127.60,5,16,'metalloid','-2, +4, +6'],
    [53,'I','碘',126.90,5,17,'halogen','-1, +1, +5, +7'],[54,'Xe','氙',131.29,5,18,'noble','0, +2, +4'],
    [55,'Cs','铯',132.91,6,1,'alkali','+1'],[56,'Ba','钡',137.33,6,2,'alkaline','+2'],
    [57,'La','镧',138.91,9,4,'lanth','+3'],[58,'Ce','铈',140.12,9,5,'lanth','+3, +4'],
    [59,'Pr','镨',140.91,9,6,'lanth','+3'],[60,'Nd','钕',144.24,9,7,'lanth','+3'],
    [61,'Pm','钷',145,9,8,'lanth','+3'],[62,'Sm','钐',150.36,9,9,'lanth','+3'],
    [63,'Eu','铕',151.96,9,10,'lanth','+3, +2'],[64,'Gd','钆',157.25,9,11,'lanth','+3'],
    [65,'Tb','铽',158.93,9,12,'lanth','+3'],[66,'Dy','镝',162.50,9,13,'lanth','+3'],
    [67,'Ho','钬',164.93,9,14,'lanth','+3'],[68,'Er','铒',167.26,9,15,'lanth','+3'],
    [69,'Tm','铥',168.93,9,16,'lanth','+3'],[70,'Yb','镱',173.05,9,17,'lanth','+3, +2'],
    [71,'Lu','镥',174.97,9,18,'lanth','+3'],
    [72,'Hf','铪',178.49,6,4,'transition','+4'],[73,'Ta','钽',180.95,6,5,'transition','+5'],
    [74,'W','钨',183.84,6,6,'transition','+6, +4'],[75,'Re','铼',186.21,6,7,'transition','+7, +4'],
    [76,'Os','锇',190.23,6,8,'transition','+4, +8'],[77,'Ir','铱',192.22,6,9,'transition','+3, +4'],
    [78,'Pt','铂',195.08,6,10,'transition','+2, +4'],[79,'Au','金',196.97,6,11,'transition','+1, +3'],
    [80,'Hg','汞',200.59,6,12,'transition','+1, +2'],[81,'Tl','铊',204.38,6,13,'post','+1, +3'],
    [82,'Pb','铅',207.2,6,14,'post','+2, +4'],[83,'Bi','铋',208.98,6,15,'post','+3, +5'],
    [84,'Po','钋',209,6,16,'metalloid','+2, +4'],[85,'At','砹',210,6,17,'halogen','-1, +1'],
    [86,'Rn','氡',222,6,18,'noble','0'],
    [87,'Fr','钫',223,7,1,'alkali','+1'],[88,'Ra','镭',226,7,2,'alkaline','+2'],
    [89,'Ac','锕',227,10,4,'actin','+3'],[90,'Th','钍',232.04,10,5,'actin','+4'],
    [91,'Pa','镤',231.04,10,6,'actin','+5'],[92,'U','铀',238.03,10,7,'actin','+6, +4'],
    [93,'Np','镎',237,10,8,'actin','+5, +4'],[94,'Pu','钚',244,10,9,'actin','+4, +3'],
    [95,'Am','镅',243,10,10,'actin','+3'],[96,'Cm','锔',247,10,11,'actin','+3'],
    [97,'Bk','锫',247,10,12,'actin','+3'],[98,'Cf','锎',251,10,13,'actin','+3'],
    [99,'Es','锿',252,10,14,'actin','+3'],[100,'Fm','镄',257,10,15,'actin','+3'],
    [101,'Md','钔',258,10,16,'actin','+3'],[102,'No','锘',259,10,17,'actin','+2, +3'],
    [103,'Lr','铹',266,10,18,'actin','+3'],
    [104,'Rf','𬬻',267,7,4,'transition','+4'],[105,'Db','𬭊',268,7,5,'transition','+5'],
    [106,'Sg','𬭳',269,7,6,'transition','+6'],[107,'Bh','𬭛',270,7,7,'transition','+7'],
    [108,'Hs','𬭶',277,7,8,'transition','+8'],[109,'Mt','鿏',278,7,9,'transition','-'],
    [110,'Ds','𫟼',281,7,10,'transition','-'],[111,'Rg','𬬭',282,7,11,'transition','-'],
    [112,'Cn','鿔',285,7,12,'transition','+2'],[113,'Nh','鿭',286,7,13,'post','+1'],
    [114,'Fl','𫓧',289,7,14,'post','+2'],[115,'Mc','镆',290,7,15,'post','+1, +3'],
    [116,'Lv','𫟷',293,7,16,'post','+2'],[117,'Ts','鿬',294,7,17,'halogen','-1'],
    [118,'Og','鿫',294,7,18,'noble','0']
  ];

  const ELEMENT_CAT_NAMES = {
    alkali: '碱金属', alkaline: '碱土金属', transition: '过渡金属',
    post: '贫金属', metalloid: '类金属', nonmetal: '非金属',
    halogen: '卤素', noble: '稀有气体', lanth: '镧系元素', actin: '锕系元素'
  };

  ChemLab.CHEMICALS = CHEMICALS;
  ChemLab.ELEMENTS = ELEMENTS;
  ChemLab.ELEMENT_CAT_NAMES = ELEMENT_CAT_NAMES;
})(window);
