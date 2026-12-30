/**
 * ChemBench · 化学反应方程式库
 * 覆盖 70+ 真实配平反应：酸碱中和、沉淀、络合显色、金属置换、产气、氧化还原、热分解
 */
(function (global) {
  'use strict';

  const ChemLab = (global.ChemLab = global.ChemLab || {});

  /**
   * 反应条目字段：
   * id: 唯一 ID
   * name: 反应名称
   * type: 反应分类（中和 / 沉淀 / 络合 / 置换 / 产气 / 氧化还原 / 热分解 / 水化）
   * eqHtml: 带上下标与箭头 HTML 配平方程式
   * ionicHtml: 离子方程式（可选）
   * reactants: { chemId: coeff }
   * products: { chemId: coeff }
   * catalyst: [chemId, ...]（存在任意一种催化剂即可显著加速或触发）
   * requireWater: 是否需要水溶液介质（默认 false，溶液反应一般设为 true 或自动在有水时快速进行）
   * minTemp: 最低反应温度 (°C，默认 0)
   * enthalpy: ΔH (kJ/mol，负值放热，正值吸热)
   * rate: 反应速率常数 (mol/s 量级，高值表示瞬时离子反应)
   * effects: { gas?: chemId, precip?: chemId, sparks?: bool, flameColor?: string, violent?: bool, smoke?: chemId }
   * phenomenon: 宏观实验现象中文描述
   */
  const REACTIONS = [
    // ==================== 1. 酸碱中和反应 ====================
    {
      id: 'hcl_naoh', name: '盐酸与氢氧化钠中和', type: '中和',
      eqHtml: 'HCl + NaOH → NaCl + H<sub>2</sub>O',
      ionicHtml: 'H<sup>+</sup> + OH<sup>−</sup> → H<sub>2</sub>O',
      reactants: { HCl: 1, NaOH: 1 }, products: { NaCl: 1, H2O: 1 },
      enthalpy: -57.3, rate: 8.0, effects: {},
      phenomenon: '强酸强碱瞬间中和并释放中和热，溶液温度升高，酸碱指示剂发生显著变色'
    },
    {
      id: 'hcl_koh', name: '盐酸与氢氧化钾中和', type: '中和',
      eqHtml: 'HCl + KOH → KCl + H<sub>2</sub>O',
      ionicHtml: 'H<sup>+</sup> + OH<sup>−</sup> → H<sub>2</sub>O',
      reactants: { HCl: 1, KOH: 1 }, products: { KCl: 1, H2O: 1 },
      enthalpy: -57.3, rate: 8.0, effects: {},
      phenomenon: '发生强酸强碱中和反应并放热，溶液 pH 向中性移动'
    },
    {
      id: 'hcl_caoh2', name: '盐酸与氢氧化钙中和', type: '中和',
      eqHtml: '2HCl + Ca(OH)<sub>2</sub> → CaCl<sub>2</sub> + 2H<sub>2</sub>O',
      ionicHtml: 'H<sup>+</sup> + OH<sup>−</sup> → H<sub>2</sub>O',
      reactants: { HCl: 2, CaOH2: 1 }, products: { CaCl2: 1, H2O: 2 },
      enthalpy: -114.6, rate: 7.0, effects: {},
      phenomenon: '酸碱中和放热，得到澄清氯化钙溶液'
    },
    {
      id: 'hcl_nh3', name: '盐酸与氨水中和', type: '中和',
      eqHtml: 'HCl + NH<sub>3</sub>·H<sub>2</sub>O → NH<sub>4</sub>Cl + H<sub>2</sub>O',
      ionicHtml: 'H<sup>+</sup> + NH<sub>3</sub>·H<sub>2</sub>O → NH<sub>4</sub><sup>+</sup> + H<sub>2</sub>O',
      reactants: { HCl: 1, NH3H2O: 1 }, products: { NH4Cl: 1, H2O: 1 },
      enthalpy: -52.2, rate: 7.0, effects: {},
      phenomenon: '中和放热，生成弱酸性氯化铵溶液'
    },
    {
      id: 'h2so4_naoh', name: '硫酸与氢氧化钠中和', type: '中和',
      eqHtml: 'H<sub>2</sub>SO<sub>4</sub> + 2NaOH → Na<sub>2</sub>SO<sub>4</sub> + 2H<sub>2</sub>O',
      ionicHtml: 'H<sup>+</sup> + OH<sup>−</sup> → H<sub>2</sub>O',
      reactants: { H2SO4: 1, NaOH: 2 }, products: { Na2SO4: 1, H2O: 2 },
      enthalpy: -114.6, rate: 8.0, effects: {},
      phenomenon: '剧烈放热，二元强酸与强碱中和生成硫酸钠'
    },
    {
      id: 'h2so4_koh', name: '硫酸与氢氧化钾中和', type: '中和',
      eqHtml: 'H<sub>2</sub>SO<sub>4</sub> + 2KOH → K<sub>2</sub>SO<sub>4</sub> + 2H<sub>2</sub>O',
      ionicHtml: 'H<sup>+</sup> + OH<sup>−</sup> → H<sub>2</sub>O',
      reactants: { H2SO4: 1, KOH: 2 }, products: { K2SO4: 1, H2O: 2 },
      enthalpy: -114.6, rate: 8.0, effects: {},
      phenomenon: '放热生成硫酸钾和水'
    },
    {
      id: 'h2so4_baoh2', name: '硫酸与氢氧化钡中和沉淀', type: '沉淀',
      eqHtml: 'H<sub>2</sub>SO<sub>4</sub> + Ba(OH)<sub>2</sub> → BaSO<sub>4</sub>↓ + 2H<sub>2</sub>O',
      ionicHtml: '2H<sup>+</sup> + SO<sub>4</sub><sup>2−</sup> + Ba<sup>2+</sup> + 2OH<sup>−</sup> → BaSO<sub>4</sub>↓ + 2H<sub>2</sub>O',
      reactants: { H2SO4: 1, BaOH2: 1 }, products: { BaSO4: 1, H2O: 2 },
      enthalpy: -140.0, rate: 8.0, effects: { precip: 'BaSO4' },
      phenomenon: '立刻生成大量白色硫酸钡沉淀，溶液电导率急剧下降，明显放热'
    },
    {
      id: 'h2so4_caoh2', name: '硫酸与氢氧化钙中和', type: '沉淀',
      eqHtml: 'H<sub>2</sub>SO<sub>4</sub> + Ca(OH)<sub>2</sub> → CaSO<sub>4</sub>↓ + 2H<sub>2</sub>O',
      reactants: { H2SO4: 1, CaOH2: 1 }, products: { CaSO4: 1, H2O: 2 },
      enthalpy: -118.0, rate: 6.5, effects: { precip: 'CaSO4' },
      phenomenon: '酸碱中和放热并析出白色微溶硫酸钙沉淀'
    },
    {
      id: 'h2so4_nh3', name: '硫酸与氨水中和', type: '中和',
      eqHtml: 'H<sub>2</sub>SO<sub>4</sub> + 2NH<sub>3</sub>·H<sub>2</sub>O → (NH<sub>4</sub>)<sub>2</sub>SO<sub>4</sub> + 2H<sub>2</sub>O',
      reactants: { H2SO4: 1, NH3H2O: 2 }, products: { NH42SO4: 1, H2O: 2 },
      enthalpy: -104.0, rate: 7.0, effects: {},
      phenomenon: '生成硫酸铵并释放热量'
    },
    {
      id: 'hno3_naoh', name: '硝酸与氢氧化钠中和', type: '中和',
      eqHtml: 'HNO<sub>3</sub> + NaOH → NaNO<sub>3</sub> + H<sub>2</sub>O',
      ionicHtml: 'H<sup>+</sup> + OH<sup>−</sup> → H<sub>2</sub>O',
      reactants: { HNO3: 1, NaOH: 1 }, products: { NaNO3: 1, H2O: 1 },
      enthalpy: -57.3, rate: 8.0, effects: {},
      phenomenon: '强酸强碱中和放热，生成无色硝酸钠溶液'
    },
    {
      id: 'hno3_koh', name: '硝酸与氢氧化钾中和', type: '中和',
      eqHtml: 'HNO<sub>3</sub> + KOH → KNO<sub>3</sub> + H<sub>2</sub>O',
      reactants: { HNO3: 1, KOH: 1 }, products: { KNO3: 1, H2O: 1 },
      enthalpy: -57.3, rate: 8.0, effects: {},
      phenomenon: '酸碱中和放热，生成硝酸钾溶液'
    },
    {
      id: 'hac_naoh', name: '乙酸与氢氧化钠中和', type: '中和',
      eqHtml: 'CH<sub>3</sub>COOH + NaOH → CH<sub>3</sub>COONa + H<sub>2</sub>O',
      ionicHtml: 'CH<sub>3</sub>COOH + OH<sup>−</sup> → CH<sub>3</sub>COO<sup>−</sup> + H<sub>2</sub>O',
      reactants: { CH3COOH: 1, NaOH: 1 }, products: { CH3COONa: 1, H2O: 1 },
      enthalpy: -56.1, rate: 7.0, effects: {},
      phenomenon: '弱酸与强碱中和，计量点溶液因醋酸根水解呈微碱性'
    },
    {
      id: 'h3po4_naoh', name: '磷酸与氢氧化钠中和', type: '中和',
      eqHtml: 'H<sub>3</sub>PO<sub>4</sub> + 3NaOH → Na<sub>3</sub>PO<sub>4</sub> + 3H<sub>2</sub>O',
      reactants: { H3PO4: 1, NaOH: 3 }, products: { Na3PO4: 1, H2O: 3 },
      enthalpy: -145.0, rate: 6.5, effects: {},
      phenomenon: '三元中强酸与强碱放热中和'
    },

    // ==================== 2. 经典沉淀反应 ====================
    {
      id: 'agno3_nacl', name: '硝酸银与氯化钠沉淀', type: '沉淀',
      eqHtml: 'AgNO<sub>3</sub> + NaCl → AgCl↓ + NaNO<sub>3</sub>',
      ionicHtml: 'Ag<sup>+</sup> + Cl<sup>−</sup> → AgCl↓',
      reactants: { AgNO3: 1, NaCl: 1 }, products: { AgCl: 1, NaNO3: 1 },
      enthalpy: -65.5, rate: 9.0, effects: { precip: 'AgCl' },
      phenomenon: '立即生成致密的白色凝乳状氯化银沉淀'
    },
    {
      id: 'agno3_hcl', name: '硝酸银与盐酸沉淀', type: '沉淀',
      eqHtml: 'AgNO<sub>3</sub> + HCl → AgCl↓ + HNO<sub>3</sub>',
      ionicHtml: 'Ag<sup>+</sup> + Cl<sup>−</sup> → AgCl↓',
      reactants: { AgNO3: 1, HCl: 1 }, products: { AgCl: 1, HNO3: 1 },
      enthalpy: -65.5, rate: 9.0, effects: { precip: 'AgCl' },
      phenomenon: '生成不溶于稀硝酸的白色 AgCl 沉淀'
    },
    {
      id: 'agno3_kcl', name: '硝酸银与氯化钾沉淀', type: '沉淀',
      eqHtml: 'AgNO<sub>3</sub> + KCl → AgCl↓ + KNO<sub>3</sub>',
      ionicHtml: 'Ag<sup>+</sup> + Cl<sup>−</sup> → AgCl↓',
      reactants: { AgNO3: 1, KCl: 1 }, products: { AgCl: 1, KNO3: 1 },
      enthalpy: -65.5, rate: 9.0, effects: { precip: 'AgCl' },
      phenomenon: '立即生成白色氯化银沉淀'
    },
    {
      id: 'agno3_ki', name: '硝酸银与碘化钾沉淀', type: '沉淀',
      eqHtml: 'AgNO<sub>3</sub> + KI → AgI↓ + KNO<sub>3</sub>',
      ionicHtml: 'Ag<sup>+</sup> + I<sup>−</sup> → AgI↓',
      reactants: { AgNO3: 1, KI: 1 }, products: { AgI: 1, KNO3: 1 },
      enthalpy: -112.0, rate: 9.0, effects: { precip: 'AgI' },
      phenomenon: '迅速生成亮黄色碘化银沉淀'
    },
    {
      id: 'pb_ki_golden_rain', name: '黄金雨 (硝酸铅与碘化钾)', type: '沉淀',
      eqHtml: 'Pb(NO<sub>3</sub>)<sub>2</sub> + 2KI → PbI<sub>2</sub>↓ + 2KNO<sub>3</sub>',
      ionicHtml: 'Pb<sup>2+</sup> + 2I<sup>−</sup> → PbI<sub>2</sub>↓',
      reactants: { PbNO32: 1, KI: 2 }, products: { PbI2: 1, KNO3: 2 },
      enthalpy: -54.0, rate: 8.5, effects: { precip: 'PbI2' },
      phenomenon: '溶液中瞬间绽放耀眼的金黄色碘化铅结晶沉淀，如“黄金雨”般沉降'
    },
    {
      id: 'bacl2_h2so4', name: '氯化钡与硫酸沉淀', type: '沉淀',
      eqHtml: 'BaCl<sub>2</sub> + H<sub>2</sub>SO<sub>4</sub> → BaSO<sub>4</sub>↓ + 2HCl',
      ionicHtml: 'Ba<sup>2+</sup> + SO<sub>4</sub><sup>2−</sup> → BaSO<sub>4</sub>↓',
      reactants: { BaCl2: 1, H2SO4: 1 }, products: { BaSO4: 1, HCl: 2 },
      enthalpy: -26.0, rate: 9.0, effects: { precip: 'BaSO4' },
      phenomenon: '立刻生成不溶于酸的白色硫酸钡沉淀'
    },
    {
      id: 'bacl2_na2so4', name: '氯化钡与硫酸钠沉淀', type: '沉淀',
      eqHtml: 'BaCl<sub>2</sub> + Na<sub>2</sub>SO<sub>4</sub> → BaSO<sub>4</sub>↓ + 2NaCl',
      ionicHtml: 'Ba<sup>2+</sup> + SO<sub>4</sub><sup>2−</sup> → BaSO<sub>4</sub>↓',
      reactants: { BaCl2: 1, Na2SO4: 1 }, products: { BaSO4: 1, NaCl: 2 },
      enthalpy: -26.0, rate: 9.0, effects: { precip: 'BaSO4' },
      phenomenon: '生成大量洁白硫酸钡沉淀'
    },
    {
      id: 'bacl2_cuso4', name: '氯化钡与硫酸铜复分解', type: '沉淀',
      eqHtml: 'BaCl<sub>2</sub> + CuSO<sub>4</sub> → BaSO<sub>4</sub>↓ + CuCl<sub>2</sub>',
      ionicHtml: 'Ba<sup>2+</sup> + SO<sub>4</sub><sup>2−</sup> → BaSO<sub>4</sub>↓',
      reactants: { BaCl2: 1, CuSO4: 1 }, products: { BaSO4: 1, CuCl2: 1 },
      enthalpy: -26.0, rate: 8.5, effects: { precip: 'BaSO4' },
      phenomenon: '生成白色硫酸钡沉淀，上清液呈蓝绿色氯化铜'
    },
    {
      id: 'bacl2_na2co3', name: '氯化钡与碳酸钠沉淀', type: '沉淀',
      eqHtml: 'BaCl<sub>2</sub> + Na<sub>2</sub>CO<sub>3</sub> → BaCO<sub>3</sub>↓ + 2NaCl',
      ionicHtml: 'Ba<sup>2+</sup> + CO<sub>3</sub><sup>2−</sup> → BaCO<sub>3</sub>↓',
      reactants: { BaCl2: 1, Na2CO3: 1 }, products: { BaCO3: 1, NaCl: 2 },
      enthalpy: -10.0, rate: 8.0, effects: { precip: 'BaCO3' },
      phenomenon: '生成白色碳酸钡沉淀'
    },
    {
      id: 'cacl2_na2co3', name: '氯化钙与碳酸钠沉淀', type: '沉淀',
      eqHtml: 'CaCl<sub>2</sub> + Na<sub>2</sub>CO<sub>3</sub> → CaCO<sub>3</sub>↓ + 2NaCl',
      ionicHtml: 'Ca<sup>2+</sup> + CO<sub>3</sub><sup>2−</sup> → CaCO<sub>3</sub>↓',
      reactants: { CaCl2: 1, Na2CO3: 1 }, products: { CaCO3: 1, NaCl: 2 },
      enthalpy: -12.0, rate: 8.0, effects: { precip: 'CaCO3' },
      phenomenon: '溶液迅速浑浊，生成白色碳酸钙沉淀'
    },
    {
      id: 'cuso4_naoh', name: '硫酸铜与氢氧化钠沉淀', type: '沉淀',
      eqHtml: 'CuSO<sub>4</sub> + 2NaOH → Cu(OH)<sub>2</sub>↓ + Na<sub>2</sub>SO<sub>4</sub>',
      ionicHtml: 'Cu<sup>2+</sup> + 2OH<sup>−</sup> → Cu(OH)<sub>2</sub>↓',
      reactants: { CuSO4: 1, NaOH: 2 }, products: { CuOH2: 1, Na2SO4: 1 },
      enthalpy: -45.0, rate: 8.5, effects: { precip: 'CuOH2' },
      phenomenon: '产生鲜艳的天蓝色絮状氢氧化铜沉淀'
    },
    {
      id: 'cuso4_koh', name: '硫酸铜与氢氧化钾沉淀', type: '沉淀',
      eqHtml: 'CuSO<sub>4</sub> + 2KOH → Cu(OH)<sub>2</sub>↓ + K<sub>2</sub>SO<sub>4</sub>',
      ionicHtml: 'Cu<sup>2+</sup> + 2OH<sup>−</sup> → Cu(OH)<sub>2</sub>↓',
      reactants: { CuSO4: 1, KOH: 2 }, products: { CuOH2: 1, K2SO4: 1 },
      enthalpy: -45.0, rate: 8.5, effects: { precip: 'CuOH2' },
      phenomenon: '产生蓝色絮状氢氧化铜沉淀'
    },
    {
      id: 'cucl2_naoh', name: '氯化铜与氢氧化钠沉淀', type: '沉淀',
      eqHtml: 'CuCl<sub>2</sub> + 2NaOH → Cu(OH)<sub>2</sub>↓ + 2NaCl',
      ionicHtml: 'Cu<sup>2+</sup> + 2OH<sup>−</sup> → Cu(OH)<sub>2</sub>↓',
      reactants: { CuCl2: 1, NaOH: 2 }, products: { CuOH2: 1, NaCl: 2 },
      enthalpy: -45.0, rate: 8.5, effects: { precip: 'CuOH2' },
      phenomenon: '生成蓝色氢氧化铜沉淀'
    },
    {
      id: 'fecl3_naoh', name: '氯化铁与氢氧化钠沉淀', type: '沉淀',
      eqHtml: 'FeCl<sub>3</sub> + 3NaOH → Fe(OH)<sub>3</sub>↓ + 3NaCl',
      ionicHtml: 'Fe<sup>3+</sup> + 3OH<sup>−</sup> → Fe(OH)<sub>3</sub>↓',
      reactants: { FeCl3: 1, NaOH: 3 }, products: { FeOH3: 1, NaCl: 3 },
      enthalpy: -68.0, rate: 8.5, effects: { precip: 'FeOH3' },
      phenomenon: '生成大量红褐色絮状氢氧化铁沉淀'
    },
    {
      id: 'fecl3_nh3', name: '氯化铁与氨水沉淀', type: '沉淀',
      eqHtml: 'FeCl<sub>3</sub> + 3NH<sub>3</sub>·H<sub>2</sub>O → Fe(OH)<sub>3</sub>↓ + 3NH<sub>4</sub>Cl',
      ionicHtml: 'Fe<sup>3+</sup> + 3NH<sub>3</sub>·H<sub>2</sub>O → Fe(OH)<sub>3</sub>↓ + 3NH<sub>4</sub><sup>+</sup>',
      reactants: { FeCl3: 1, NH3H2O: 3 }, products: { FeOH3: 1, NH4Cl: 3 },
      enthalpy: -54.0, rate: 8.0, effects: { precip: 'FeOH3' },
      phenomenon: '生成红褐色氢氧化铁沉淀'
    },
    {
      id: 'feso4_naoh', name: '硫酸亚铁与氢氧化钠沉淀', type: '沉淀',
      eqHtml: 'FeSO<sub>4</sub> + 2NaOH → Fe(OH)<sub>2</sub>↓ + Na<sub>2</sub>SO<sub>4</sub>',
      ionicHtml: 'Fe<sup>2+</sup> + 2OH<sup>−</sup> → Fe(OH)<sub>2</sub>↓',
      reactants: { FeSO4: 1, NaOH: 2 }, products: { FeOH2: 1, Na2SO4: 1 },
      enthalpy: -38.0, rate: 8.0, effects: { precip: 'FeOH2' },
      phenomenon: '先产生灰绿色氢氧化亚铁沉淀（暴露空气中易被缓慢氧化为红褐色）'
    },
    {
      id: 'feoh2_oxidize', name: '氢氧化亚铁被双氧水氧化', type: '氧化还原',
      eqHtml: '2Fe(OH)<sub>2</sub> + H<sub>2</sub>O<sub>2</sub> → 2Fe(OH)<sub>3</sub>↓',
      reactants: { FeOH2: 2, H2O2: 1 }, products: { FeOH3: 2 },
      enthalpy: -190.0, rate: 3.0, effects: { precip: 'FeOH3' },
      phenomenon: '灰绿色氢氧化亚铁迅速氧化转变为红褐色氢氧化铁沉淀'
    },
    {
      id: 'mgso4_naoh', name: '硫酸镁与氢氧化钠沉淀', type: '沉淀',
      eqHtml: 'MgSO<sub>4</sub> + 2NaOH → Mg(OH)<sub>2</sub>↓ + Na<sub>2</sub>SO<sub>4</sub>',
      ionicHtml: 'Mg<sup>2+</sup> + 2OH<sup>−</sup> → Mg(OH)<sub>2</sub>↓',
      reactants: { MgSO4: 1, NaOH: 2 }, products: { MgOH2: 1, Na2SO4: 1 },
      enthalpy: -30.0, rate: 8.0, effects: { precip: 'MgOH2' },
      phenomenon: '生成白色氢氧化镁沉淀'
    },
    {
      id: 'alcl3_naoh', name: '氯化铝与氢氧化钠沉淀', type: '沉淀',
      eqHtml: 'AlCl<sub>3</sub> + 3NaOH → Al(OH)<sub>3</sub>↓ + 3NaCl',
      ionicHtml: 'Al<sup>3+</sup> + 3OH<sup>−</sup> → Al(OH)<sub>3</sub>↓',
      reactants: { AlCl3: 1, NaOH: 3 }, products: { AlOH3: 1, NaCl: 3 },
      enthalpy: -72.0, rate: 8.0, effects: { precip: 'AlOH3' },
      phenomenon: '生成白色胶状氢氧化铝沉淀（继续加过量 NaOH 可复溶）'
    },
    {
      id: 'aloh3_naoh_dissolve', name: '氢氧化铝溶于过量强碱', type: '络合',
      eqHtml: 'Al(OH)<sub>3</sub> + NaOH → NaAlO<sub>2</sub> + 2H<sub>2</sub>O',
      ionicHtml: 'Al(OH)<sub>3</sub> + OH<sup>−</sup> → AlO<sub>2</sub><sup>−</sup> + 2H<sub>2</sub>O',
      reactants: { AlOH3: 1, NaOH: 1 }, products: { NaAlO2: 1, H2O: 2 },
      enthalpy: -22.0, rate: 1.5, effects: {},
      phenomenon: '白色胶状氢氧化铝沉淀在过量氢氧化钠中逐渐溶解变澄清'
    },

    // ==================== 3. 特征显色与络合反应 ====================
    {
      id: 'fecl3_kscn', name: '氯化铁与硫氰化钾血红络合', type: '络合',
      eqHtml: 'FeCl<sub>3</sub> + 3KSCN ⇌ Fe(SCN)<sub>3</sub> + 3KCl',
      ionicHtml: 'Fe<sup>3+</sup> + 3SCN<sup>−</sup> ⇌ Fe(SCN)<sub>3</sub>',
      reactants: { FeCl3: 1, KSCN: 3 }, products: { FeSCN3: 1, KCl: 3 },
      enthalpy: -15.0, rate: 9.0, effects: {},
      phenomenon: '溶液瞬间变为浓郁血红色，是 Fe³⁺ 的高灵敏特征显色反应'
    },
    {
      id: 'fecl3_prussian_blue', name: '普鲁士蓝生成反应', type: '络合',
      eqHtml: '4FeCl<sub>3</sub> + 3K<sub>4</sub>[Fe(CN)<sub>6</sub>] → Fe<sub>4</sub>[Fe(CN)<sub>6</sub>]<sub>3</sub>↓ + 12KCl',
      reactants: { FeCl3: 4, K4FeCN6: 3 }, products: { PrussianBlue: 1, KCl: 12 },
      enthalpy: -82.0, rate: 8.5, effects: { precip: 'PrussianBlue' },
      phenomenon: '立即产生极为深邃的普鲁士蓝（铁蓝）沉淀'
    },
    {
      id: 'cuso4_nh3_complex', name: '硫酸铜与过量氨水铜氨络合', type: '络合',
      eqHtml: 'CuSO<sub>4</sub> + 4NH<sub>3</sub>·H<sub>2</sub>O → [Cu(NH<sub>3</sub>)<sub>4</sub>]SO<sub>4</sub> + 4H<sub>2</sub>O',
      ionicHtml: 'Cu<sup>2+</sup> + 4NH<sub>3</sub> → [Cu(NH<sub>3</sub>)<sub>4</sub>]<sup>2+</sup>',
      reactants: { CuSO4: 1, NH3H2O: 4 }, products: { CuNH34SO4: 1, H2O: 4 },
      enthalpy: -76.0, rate: 6.5, effects: {},
      phenomenon: '溶液转为宝石般深蓝色，生成四氨合铜(II)络离子'
    },
    {
      id: 'cuoh2_nh3_complex', name: '氢氧化铜溶于氨水', type: '络合',
      eqHtml: 'Cu(OH)<sub>2</sub> + 4NH<sub>3</sub>·H<sub>2</sub>O + Na<sub>2</sub>SO<sub>4</sub> → [Cu(NH<sub>3</sub>)<sub>4</sub>]SO<sub>4</sub> + 2NaOH + 4H<sub>2</sub>O',
      reactants: { CuOH2: 1, NH3H2O: 4, Na2SO4: 1 }, products: { CuNH34SO4: 1, NaOH: 2, H2O: 4 },
      enthalpy: -42.0, rate: 3.0, effects: {},
      phenomenon: '蓝色氢氧化铜沉淀在氨水中溶解，溶液转为深蓝色铜氨络合物'
    },
    {
      id: 'starch_iodine', name: '淀粉遇碘变蓝', type: '络合',
      eqHtml: '淀粉 + I<sub>2</sub> ⇌ 淀粉·I<sub>2</sub> (深蓝络合物)',
      reactants: { Starch: 1, I2: 1 }, products: { StarchI2: 1 },
      enthalpy: -18.0, rate: 8.5, effects: {},
      phenomenon: '溶液立即显现深蓝紫色（碘分子嵌入直链淀粉螺旋腔内）'
    },

    // ==================== 4. 金属与水 / 酸 / 碱 / 盐置换反应 ====================
    {
      id: 'na_h2o', name: '金属钠与水剧烈反应', type: '置换',
      eqHtml: '2Na + 2H<sub>2</sub>O → 2NaOH + H<sub>2</sub>↑',
      ionicHtml: '2Na + 2H<sub>2</sub>O → 2Na<sup>+</sup> + 2OH<sup>−</sup> + H<sub>2</sub>↑',
      reactants: { Na: 2, H2O: 2 }, products: { NaOH: 2, H2: 1 },
      enthalpy: -368.0, rate: 0.45, effects: { gas: 'H2', sparks: true, flameColor: '#ffaa00', violent: true },
      phenomenon: '钠浮于水面熔成闪亮小球四处游动，剧烈放出氢气并伴随大量放热与火花；若滴有酚酞则溶液迅速变红！'
    },
    {
      id: 'k_h2o', name: '金属钾与水燃爆反应', type: '置换',
      eqHtml: '2K + 2H<sub>2</sub>O → 2KOH + H<sub>2</sub>↑',
      ionicHtml: '2K + 2H<sub>2</sub>O → 2K<sup>+</sup> + 2OH<sup>−</sup> + H<sub>2</sub>↑',
      reactants: { K: 2, H2O: 2 }, products: { KOH: 2, H2: 1 },
      enthalpy: -393.0, rate: 0.72, effects: { gas: 'H2', sparks: true, flameColor: '#c084fc', violent: true },
      phenomenon: '钾遇水极其剧烈反应，瞬间引燃氢气呈现明亮紫色火焰并剧烈放热！'
    },
    {
      id: 'mg_hcl', name: '镁与盐酸剧烈产氢', type: '置换',
      eqHtml: 'Mg + 2HCl → MgCl<sub>2</sub> + H<sub>2</sub>↑',
      ionicHtml: 'Mg + 2H<sup>+</sup> → Mg<sup>2+</sup> + H<sub>2</sub>↑',
      reactants: { Mg: 1, HCl: 2 }, products: { MgCl2: 1, H2: 1 },
      enthalpy: -462.0, rate: 0.36, effects: { gas: 'H2' },
      phenomenon: '镁迅速溶解，剧烈冒出大量无色氢气气泡并明显放热'
    },
    {
      id: 'mg_h2so4', name: '镁与硫酸产氢', type: '置换',
      eqHtml: 'Mg + H<sub>2</sub>SO<sub>4</sub> → MgSO<sub>4</sub> + H<sub>2</sub>↑',
      ionicHtml: 'Mg + 2H<sup>+</sup> → Mg<sup>2+</sup> + H<sub>2</sub>↑',
      reactants: { Mg: 1, H2SO4: 1 }, products: { MgSO4: 1, H2: 1 },
      enthalpy: -462.0, rate: 0.36, effects: { gas: 'H2' },
      phenomenon: '镁带迅速反应产生大量氢气气泡并放热'
    },
    {
      id: 'zn_hcl', name: '锌与盐酸制氢气', type: '置换',
      eqHtml: 'Zn + 2HCl → ZnCl<sub>2</sub> + H<sub>2</sub>↑',
      ionicHtml: 'Zn + 2H<sup>+</sup> → Zn<sup>2+</sup> + H<sub>2</sub>↑',
      reactants: { Zn: 1, HCl: 2 }, products: { ZnCl2: 1, H2: 1 },
      enthalpy: -153.9, rate: 0.16, effects: { gas: 'H2' },
      phenomenon: '锌粒表面均匀持续冒出大量氢气气泡，锌逐渐溶解'
    },
    {
      id: 'zn_h2so4', name: '锌与稀硫酸制氢气', type: '置换',
      eqHtml: 'Zn + H<sub>2</sub>SO<sub>4</sub> → ZnSO<sub>4</sub> + H<sub>2</sub>↑',
      ionicHtml: 'Zn + 2H<sup>+</sup> → Zn<sup>2+</sup> + H<sub>2</sub>↑',
      reactants: { Zn: 1, H2SO4: 1 }, products: { ZnSO4: 1, H2: 1 },
      enthalpy: -153.9, rate: 0.16, effects: { gas: 'H2' },
      phenomenon: '锌粒与硫酸平稳反应持续放出氢气'
    },
    {
      id: 'fe_hcl', name: '铁与盐酸反应', type: '置换',
      eqHtml: 'Fe + 2HCl → FeCl<sub>2</sub> + H<sub>2</sub>↑',
      ionicHtml: 'Fe + 2H<sup>+</sup> → Fe<sup>2+</sup> + H<sub>2</sub>↑',
      reactants: { Fe: 1, HCl: 2 }, products: { FeCl2: 1, H2: 1 },
      enthalpy: -89.0, rate: 0.11, effects: { gas: 'H2' },
      phenomenon: '铁表面冒出气泡，溶液逐渐转为浅绿色氯化亚铁'
    },
    {
      id: 'fe_h2so4', name: '铁与稀硫酸反应', type: '置换',
      eqHtml: 'Fe + H<sub>2</sub>SO<sub>4</sub> → FeSO<sub>4</sub> + H<sub>2</sub>↑',
      ionicHtml: 'Fe + 2H<sup>+</sup> → Fe<sup>2+</sup> + H<sub>2</sub>↑',
      reactants: { Fe: 1, H2SO4: 1 }, products: { FeSO4: 1, H2: 1 },
      enthalpy: -89.0, rate: 0.11, effects: { gas: 'H2' },
      phenomenon: '放出氢气气泡，溶液变为浅绿色硫酸亚铁'
    },
    {
      id: 'al_hcl', name: '铝与盐酸反应', type: '置换',
      eqHtml: '2Al + 6HCl → 2AlCl<sub>3</sub> + 3H<sub>2</sub>↑',
      ionicHtml: '2Al + 6H<sup>+</sup> → 2Al<sup>3+</sup> + 3H<sub>2</sub>↑',
      reactants: { Al: 2, HCl: 6 }, products: { AlCl3: 2, H2: 3 },
      enthalpy: -1060.0, rate: 0.14, effects: { gas: 'H2' },
      phenomenon: '铝片迅速产生密集氢气气泡并放出显著热量'
    },
    {
      id: 'al_naoh', name: '铝与氢氧化钠溶液反应', type: '置换',
      eqHtml: '2Al + 2NaOH + 2H<sub>2</sub>O → 2NaAlO<sub>2</sub> + 3H<sub>2</sub>↑',
      ionicHtml: '2Al + 2OH<sup>−</sup> + 2H<sub>2</sub>O → 2AlO<sub>2</sub><sup>−</sup> + 3H<sub>2</sub>↑',
      reactants: { Al: 2, NaOH: 2, H2O: 2 }, products: { NaAlO2: 2, H2: 3 },
      enthalpy: -830.0, rate: 0.12, effects: { gas: 'H2' },
      phenomenon: '两性金属铝在强碱中溶解并放出大量氢气'
    },
    {
      id: 'fe_cuso4', name: '湿法炼铜 (铁置换硫酸铜)', type: '置换',
      eqHtml: 'Fe + CuSO<sub>4</sub> → FeSO<sub>4</sub> + Cu↓',
      ionicHtml: 'Fe + Cu<sup>2+</sup> → Fe<sup>2+</sup> + Cu↓',
      reactants: { Fe: 1, CuSO4: 1 }, products: { FeSO4: 1, Cu: 1 },
      enthalpy: -154.0, rate: 0.08, effects: { precip: 'Cu' },
      phenomenon: '紫红色单质铜逐渐析出沉积，蓝色硫酸铜溶液转为浅绿色硫酸亚铁'
    },
    {
      id: 'zn_cuso4', name: '锌置换硫酸铜', type: '置换',
      eqHtml: 'Zn + CuSO<sub>4</sub> → ZnSO<sub>4</sub> + Cu↓',
      ionicHtml: 'Zn + Cu<sup>2+</sup> → Zn<sup>2+</sup> + Cu↓',
      reactants: { Zn: 1, CuSO4: 1 }, products: { ZnSO4: 1, Cu: 1 },
      enthalpy: -217.0, rate: 0.12, effects: { precip: 'Cu' },
      phenomenon: '蓝色溶液逐渐褪色变无色，底部析出红色金属铜并放热'
    },
    {
      id: 'cu_agno3', name: '铜与硝酸银置换 (银树)', type: '置换',
      eqHtml: 'Cu + 2AgNO<sub>3</sub> → Cu(NO<sub>3</sub>)<sub>2</sub> + 2Ag↓',
      ionicHtml: 'Cu + 2Ag<sup>+</sup> → Cu<sup>2+</sup> + 2Ag↓',
      reactants: { Cu: 1, AgNO3: 2 }, products: { CuNO32: 1, Ag: 2 },
      enthalpy: -147.0, rate: 0.09, effects: { precip: 'Ag' },
      phenomenon: '亮银白色金属银结晶析出，无色硝酸银溶液逐渐变为天蓝色硝酸铜'
    },

    // ==================== 5. 碳酸盐 / 产气反应 ====================
    {
      id: 'caco3_hcl', name: '大理石与盐酸制二氧化碳', type: '产气',
      eqHtml: 'CaCO<sub>3</sub> + 2HCl → CaCl<sub>2</sub> + H<sub>2</sub>O + CO<sub>2</sub>↑',
      ionicHtml: 'CaCO<sub>3</sub> + 2H<sup>+</sup> → Ca<sup>2+</sup> + H<sub>2</sub>O + CO<sub>2</sub>↑',
      reactants: { CaCO3: 1, HCl: 2 }, products: { CaCl2: 1, H2O: 1, CO2: 1 },
      enthalpy: -15.0, rate: 0.25, effects: { gas: 'CO2' },
      phenomenon: '碳酸钙固体表面剧烈冒泡，持续放出无色二氧化碳气体'
    },
    {
      id: 'na2co3_hcl', name: '碳酸钠与盐酸反应', type: '产气',
      eqHtml: 'Na<sub>2</sub>CO<sub>3</sub> + 2HCl → 2NaCl + H<sub>2</sub>O + CO<sub>2</sub>↑',
      ionicHtml: 'CO<sub>3</sub><sup>2−</sup> + 2H<sup>+</sup> → H<sub>2</sub>O + CO<sub>2</sub>↑',
      reactants: { Na2CO3: 1, HCl: 2 }, products: { NaCl: 2, H2O: 1, CO2: 1 },
      enthalpy: -25.0, rate: 1.5, effects: { gas: 'CO2' },
      phenomenon: '迅速剧烈涌出大量二氧化碳气泡'
    },
    {
      id: 'na2co3_h2so4', name: '碳酸钠与硫酸反应', type: '产气',
      eqHtml: 'Na<sub>2</sub>CO<sub>3</sub> + H<sub>2</sub>SO<sub>4</sub> → Na<sub>2</sub>SO<sub>4</sub> + H<sub>2</sub>O + CO<sub>2</sub>↑',
      ionicHtml: 'CO<sub>3</sub><sup>2−</sup> + 2H<sup>+</sup> → H<sub>2</sub>O + CO<sub>2</sub>↑',
      reactants: { Na2CO3: 1, H2SO4: 1 }, products: { Na2SO4: 1, H2O: 1, CO2: 1 },
      enthalpy: -26.0, rate: 1.5, effects: { gas: 'CO2' },
      phenomenon: '产生大量 CO₂ 气泡'
    },
    {
      id: 'nahco3_hcl', name: '小苏打与盐酸反应', type: '产气',
      eqHtml: 'NaHCO<sub>3</sub> + HCl → NaCl + H<sub>2</sub>O + CO<sub>2</sub>↑',
      ionicHtml: 'HCO<sub>3</sub><sup>−</sup> + H<sup>+</sup> → H<sub>2</sub>O + CO<sub>2</sub>↑',
      reactants: { NaHCO3: 1, HCl: 1 }, products: { NaCl: 1, H2O: 1, CO2: 1 },
      enthalpy: +12.0, rate: 1.8, effects: { gas: 'CO2' },
      phenomenon: '剧烈冒泡产生二氧化碳，反应略微吸热使溶液降温'
    },
    {
      id: 'nahco3_hac', name: '小苏打与醋酸反应', type: '产气',
      eqHtml: 'NaHCO<sub>3</sub> + CH<sub>3</sub>COOH → CH<sub>3</sub>COONa + H<sub>2</sub>O + CO<sub>2</sub>↑',
      reactants: { NaHCO3: 1, CH3COOH: 1 }, products: { CH3COONa: 1, H2O: 1, CO2: 1 },
      enthalpy: +18.0, rate: 1.2, effects: { gas: 'CO2' },
      phenomenon: '涌出大量 CO₂ 泡沫，溶液温度明显降低（吸热反应）'
    },
    {
      id: 'na2so3_hcl', name: '亚硫酸钠与盐酸制二氧化硫', type: '产气',
      eqHtml: 'Na<sub>2</sub>SO<sub>3</sub> + 2HCl → 2NaCl + H<sub>2</sub>O + SO<sub>2</sub>↑',
      ionicHtml: 'SO<sub>3</sub><sup>2−</sup> + 2H<sup>+</sup> → H<sub>2</sub>O + SO<sub>2</sub>↑',
      reactants: { Na2SO3: 1, HCl: 2 }, products: { NaCl: 2, H2O: 1, SO2: 1 },
      enthalpy: -14.0, rate: 1.2, effects: { gas: 'SO2', smoke: 'SO2' },
      phenomenon: '放出具有刺激性气味的二氧化硫气体'
    },
    {
      id: 'na2s2o3_hcl', name: '硫代硫酸钠与盐酸歧化', type: '沉淀',
      eqHtml: 'Na<sub>2</sub>S<sub>2</sub>O<sub>3</sub> + 2HCl → 2NaCl + S↓ + SO<sub>2</sub>↑ + H<sub>2</sub>O',
      ionicHtml: 'S<sub>2</sub>O<sub>3</sub><sup>2−</sup> + 2H<sup>+</sup> → S↓ + SO<sub>2</sub>↑ + H<sub>2</sub>O',
      reactants: { Na2S2O3: 1, HCl: 2 }, products: { NaCl: 2, S: 1, SO2: 1, H2O: 1 },
      enthalpy: -22.0, rate: 0.4, effects: { precip: 'S', gas: 'SO2' },
      phenomenon: '溶液逐渐变乳白浑浊并析出淡黄色硫沉淀，同时放出 SO₂ 气体'
    },
    {
      id: 'nh4cl_naoh', name: '氯化铵与氢氧化钠加热制氨气', type: '产气',
      eqHtml: 'NH<sub>4</sub>Cl + NaOH —(Δ)→ NaCl + H<sub>2</sub>O + NH<sub>3</sub>↑',
      ionicHtml: 'NH<sub>4</sub><sup>+</sup> + OH<sup>−</sup> —(Δ)→ H<sub>2</sub>O + NH<sub>3</sub>↑',
      reactants: { NH4Cl: 1, NaOH: 1 }, products: { NaCl: 1, H2O: 1, NH3: 1 },
      minTemp: 55, enthalpy: +34.0, rate: 0.4, effects: { gas: 'NH3' },
      phenomenon: '加热后逸出有刺激性气味的碱性氨气'
    },

    // ==================== 6. 氧化还原与催化分解反应 ====================
    {
      id: 'h2o2_cat_decomp', name: '双氧水催化分解制氧气', type: '氧化还原',
      eqHtml: '2H<sub>2</sub>O<sub>2</sub> —(MnO<sub>2</sub> / KI)→ 2H<sub>2</sub>O + O<sub>2</sub>↑',
      reactants: { H2O2: 2 }, products: { H2O: 2, O2: 1 },
      catalyst: ['MnO2', 'KI', 'FeCl3'],
      enthalpy: -196.0, rate: 0.85, effects: { gas: 'O2', smoke: 'H2O_g' },
      phenomenon: '催化剂引发双氧水剧烈沸腾式分解，喷涌大量氧气气泡并伴随水蒸气放热！'
    },
    {
      id: 'cu_hno3_conc', name: '铜与硝酸反应生成红棕色 NO₂', type: '氧化还原',
      eqHtml: 'Cu + 4HNO<sub>3</sub> → Cu(NO<sub>3</sub>)<sub>2</sub> + 2NO<sub>2</sub>↑ + 2H<sub>2</sub>O',
      ionicHtml: 'Cu + 4H<sup>+</sup> + 2NO<sub>3</sub><sup>−</sup> → Cu<sup>2+</sup> + 2NO<sub>2</sub>↑ + 2H<sub>2</sub>O',
      reactants: { Cu: 1, HNO3: 4 }, products: { CuNO32: 1, NO2: 2, H2O: 2 },
      enthalpy: -175.0, rate: 0.22, effects: { gas: 'NO2', smoke: 'NO2' },
      phenomenon: '铜片迅速反应，溶液转为蓝绿色，同时腾起浓郁的红棕色二氧化氮烟雾！'
    },
    {
      id: 'naclo_hcl_cl2', name: '84消毒液与盐酸混用产毒氯气', type: '氧化还原',
      eqHtml: 'NaClO + 2HCl → NaCl + Cl<sub>2</sub>↑ + H<sub>2</sub>O',
      ionicHtml: 'ClO<sup>−</sup> + Cl<sup>−</sup> + 2H<sup>+</sup> → Cl<sub>2</sub>↑ + H<sub>2</sub>O',
      reactants: { NaClO: 1, HCl: 2 }, products: { NaCl: 1, Cl2: 1, H2O: 1 },
      enthalpy: -86.0, rate: 0.7, effects: { gas: 'Cl2', smoke: 'Cl2', violent: true },
      phenomenon: '【安全警示】剧烈产生有毒黄绿色氯气 (Cl₂) 烟雾！现实中严禁混用84与洁厕灵'
    },
    {
      id: 'kmno4_h2o2_acid', name: '酸性高锰酸钾氧化双氧水', type: '氧化还原',
      eqHtml: '2KMnO<sub>4</sub> + 5H<sub>2</sub>O<sub>2</sub> + 3H<sub>2</sub>SO<sub>4</sub> → K<sub>2</sub>SO<sub>4</sub> + 2MnSO<sub>4</sub> + 5O<sub>2</sub>↑ + 8H<sub>2</sub>O',
      ionicHtml: '2MnO<sub>4</sub><sup>−</sup> + 5H<sub>2</sub>O<sub>2</sub> + 6H<sup>+</sup> → 2Mn<sup>2+</sup> + 5O<sub>2</sub>↑ + 8H<sub>2</sub>O',
      reactants: { KMnO4: 2, H2O2: 5, H2SO4: 3 }, products: { K2SO4: 1, MnSO4: 2, O2: 5, H2O: 8 },
      enthalpy: -540.0, rate: 0.65, effects: { gas: 'O2' },
      phenomenon: '深紫红色高锰酸钾瞬间褪至无色，同时剧烈冒出大量氧气气泡并放热'
    },
    {
      id: 'kmno4_oxalic_acid', name: '高锰酸钾氧化草酸褪色', type: '氧化还原',
      eqHtml: '2KMnO<sub>4</sub> + 5H<sub>2</sub>C<sub>2</sub>O<sub>4</sub> + 3H<sub>2</sub>SO<sub>4</sub> → K<sub>2</sub>SO<sub>4</sub> + 2MnSO<sub>4</sub> + 10CO<sub>2</sub>↑ + 8H<sub>2</sub>O',
      ionicHtml: '2MnO<sub>4</sub><sup>−</sup> + 5H<sub>2</sub>C<sub>2</sub>O<sub>4</sub> + 6H<sup>+</sup> → 2Mn<sup>2+</sup> + 10CO<sub>2</sub>↑ + 8H<sub>2</sub>O',
      reactants: { KMnO4: 2, H2C2O4: 5, H2SO4: 3 }, products: { K2SO4: 1, MnSO4: 2, CO2: 10, H2O: 8 },
      enthalpy: -410.0, rate: 0.35, effects: { gas: 'CO2' },
      phenomenon: '紫红色逐渐褪为无色，放出大量二氧化碳气泡（Mn²⁺ 具自催化效应）'
    },
    {
      id: 'kmno4_feso4_acid', name: '高锰酸钾氧化硫酸亚铁', type: '氧化还原',
      eqHtml: '2KMnO<sub>4</sub> + 10FeSO<sub>4</sub> + 8H<sub>2</sub>SO<sub>4</sub> → K<sub>2</sub>SO<sub>4</sub> + 2MnSO<sub>4</sub> + 5Fe<sub>2</sub>(SO<sub>4</sub>)<sub>3</sub> + 8H<sub>2</sub>O',
      ionicHtml: 'MnO<sub>4</sub><sup>−</sup> + 5Fe<sup>2+</sup> + 8H<sup>+</sup> → Mn<sup>2+</sup> + 5Fe<sup>3+</sup> + 4H<sub>2</sub>O',
      reactants: { KMnO4: 2, FeSO4: 10, H2SO4: 8 }, products: { K2SO4: 1, MnSO4: 2, Fe2SO43: 5, H2O: 8 },
      enthalpy: -480.0, rate: 1.2, effects: {},
      phenomenon: '紫红色迅速褪去，溶液转为棕黄色 Fe³⁺'
    },
    {
      id: 'k2cr2o7_na2so3', name: '酸性重铬酸钾氧化亚硫酸钠', type: '氧化还原',
      eqHtml: 'K<sub>2</sub>Cr<sub>2</sub>O<sub>7</sub> + 3Na<sub>2</sub>SO<sub>3</sub> + 4H<sub>2</sub>SO<sub>4</sub> → Cr<sub>2</sub>(SO<sub>4</sub>)<sub>3</sub> + K<sub>2</sub>SO<sub>4</sub> + 3Na<sub>2</sub>SO<sub>4</sub> + 4H<sub>2</sub>O',
      ionicHtml: 'Cr<sub>2</sub>O<sub>7</sub><sup>2−</sup> + 3SO<sub>3</sub><sup>2−</sup> + 8H<sup>+</sup> → 2Cr<sup>3+</sup> + 3SO<sub>4</sub><sup>2−</sup> + 4H<sub>2</sub>O',
      reactants: { K2Cr2O7: 1, Na2SO3: 3, H2SO4: 4 }, products: { Cr2SO43: 1, K2SO4: 1, Na2SO4: 3, H2O: 4 },
      enthalpy: -420.0, rate: 0.8, effects: {},
      phenomenon: '橙红色重铬酸钾溶液转变为翠绿色 Cr³⁺ 溶液'
    },
    {
      id: 'k2cr2o7_ethanol', name: '重铬酸钾检验乙醇 (酒驾原理)', type: '氧化还原',
      eqHtml: '2K<sub>2</sub>Cr<sub>2</sub>O<sub>7</sub> + 3C<sub>2</sub>H<sub>5</sub>OH + 8H<sub>2</sub>SO<sub>4</sub> → 2Cr<sub>2</sub>(SO<sub>4</sub>)<sub>3</sub> + 3CH<sub>3</sub>COOH + 2K<sub>2</sub>SO<sub>4</sub> + 11H<sub>2</sub>O',
      reactants: { K2Cr2O7: 2, C2H5OH: 3, H2SO4: 8 }, products: { Cr2SO43: 2, CH3COOH: 3, K2SO4: 2, H2O: 11 },
      enthalpy: -620.0, rate: 0.45, effects: {},
      phenomenon: '橙红色酸性重铬酸钾遇乙醇迅速变为灰绿色/翠绿色 Cr³⁺ 溶液'
    },
    {
      id: 'i2_na2s2o3', name: '碘与硫代硫酸钠滴定褪色', type: '氧化还原',
      eqHtml: 'I<sub>2</sub> + 2Na<sub>2</sub>S<sub>2</sub>O<sub>3</sub> → 2NaI + Na<sub>2</sub>S<sub>4</sub>O<sub>6</sub>',
      ionicHtml: 'I<sub>2</sub> + 2S<sub>2</sub>O<sub>3</sub><sup>2−</sup> → 2I<sup>−</sup> + S<sub>4</sub>O<sub>6</sub><sup>2−</sup>',
      reactants: { I2: 1, Na2S2O3: 2 }, products: { NaI: 2, Na2S4O6: 1 },
      enthalpy: -42.0, rate: 6.0, effects: {},
      phenomenon: '棕黄色碘液（或淀粉-碘深蓝色）瞬间褪为无色透明'
    },
    {
      id: 'starch_i2_na2s2o3', name: '硫代硫酸钠还原淀粉-碘络合物', type: '氧化还原',
      eqHtml: '淀粉·I<sub>2</sub> + 2Na<sub>2</sub>S<sub>2</sub>O<sub>3</sub> → 淀粉 + 2NaI + Na<sub>2</sub>S<sub>4</sub>O<sub>6</sub>',
      reactants: { StarchI2: 1, Na2S2O3: 2 }, products: { Starch: 1, NaI: 2, Na2S4O6: 1 },
      enthalpy: -24.0, rate: 6.0, effects: {},
      phenomenon: '深蓝紫色立即褪回无色透明，碘量法滴定终点清晰显现'
    },
    {
      id: 'fecl3_ki', name: '氯化铁氧化碘化钾', type: '氧化还原',
      eqHtml: '2FeCl<sub>3</sub> + 2KI → 2FeCl<sub>2</sub> + I<sub>2</sub> + 2KCl',
      ionicHtml: '2Fe<sup>3+</sup> + 2I<sup>−</sup> → 2Fe<sup>2+</sup> + I<sub>2</sub>',
      reactants: { FeCl3: 2, KI: 2 }, products: { FeCl2: 2, I2: 1, KCl: 2 },
      enthalpy: -38.0, rate: 1.5, effects: {},
      phenomenon: '溶液变为棕褐色并析出碘单质（加入淀粉立刻显深蓝）'
    },

    // ==================== 7. 氧化物与酸 / 水反应 ====================
    {
      id: 'cao_h2o', name: '生石灰遇水剧烈放热', type: '水化',
      eqHtml: 'CaO + H<sub>2</sub>O → Ca(OH)<sub>2</sub>',
      reactants: { CaO: 1, H2O: 1 }, products: { CaOH2: 1 },
      enthalpy: -65.2, rate: 0.65, effects: { smoke: 'H2O_g' },
      phenomenon: '生石灰遇水剧烈放热，溶液温度飙升甚至沸腾冒白汽，转为强碱性石灰水'
    },
    {
      id: 'na2o2_h2o', name: '过氧化钠与水制氧气', type: '氧化还原',
      eqHtml: '2Na<sub>2</sub>O<sub>2</sub> + 2H<sub>2</sub>O → 4NaOH + O<sub>2</sub>↑',
      reactants: { Na2O2: 2, H2O: 2 }, products: { NaOH: 4, O2: 1 },
      enthalpy: -286.0, rate: 0.9, effects: { gas: 'O2', sparks: true },
      phenomenon: '淡黄色过氧化钠遇水剧烈放出大量氧气并强烈放热，溶液呈强碱性'
    },
    {
      id: 'cuo_h2so4', name: '氧化铜溶于稀硫酸', type: '中和',
      eqHtml: 'CuO + H<sub>2</sub>SO<sub>4</sub> → CuSO<sub>4</sub> + H<sub>2</sub>O',
      ionicHtml: 'CuO + 2H<sup>+</sup> → Cu<sup>2+</sup> + H<sub>2</sub>O',
      reactants: { CuO: 1, H2SO4: 1 }, products: { CuSO4: 1, H2O: 1 },
      enthalpy: -64.0, rate: 0.2, effects: {},
      phenomenon: '黑色氧化铜粉末逐渐溶解，溶液由无色变为清澈天蓝色'
    },
    {
      id: 'cuo_hcl', name: '氧化铜溶于盐酸', type: '中和',
      eqHtml: 'CuO + 2HCl → CuCl<sub>2</sub> + H<sub>2</sub>O',
      ionicHtml: 'CuO + 2H<sup>+</sup> → Cu<sup>2+</sup> + H<sub>2</sub>O',
      reactants: { CuO: 1, HCl: 2 }, products: { CuCl2: 1, H2O: 1 },
      enthalpy: -62.0, rate: 0.2, effects: {},
      phenomenon: '黑色固体逐渐溶解，得到蓝绿色氯化铜溶液'
    },
    {
      id: 'fe2o3_hcl', name: '氧化铁除锈 (铁红溶于盐酸)', type: '中和',
      eqHtml: 'Fe<sub>2</sub>O<sub>3</sub> + 6HCl → 2FeCl<sub>3</sub> + 3H<sub>2</sub>O',
      ionicHtml: 'Fe<sub>2</sub>O<sub>3</sub> + 6H<sup>+</sup> → 2Fe<sup>3+</sup> + 3H<sub>2</sub>O',
      reactants: { Fe2O3: 1, HCl: 6 }, products: { FeCl3: 2, H2O: 3 },
      enthalpy: -95.0, rate: 0.14, effects: {},
      phenomenon: '红棕色氧化铁粉末溶解，无色盐酸转为棕黄色氯化铁溶液'
    },

    // ==================== 8. 有机还原与加热分解反应 ====================
    {
      id: 'glucose_cuoh2_heat', name: '葡萄糖与新制氢氧化铜共热', type: '氧化还原',
      eqHtml: 'C<sub>6</sub>H<sub>12</sub>O<sub>6</sub> + 2Cu(OH)<sub>2</sub> + NaOH —(Δ)→ C<sub>6</sub>H<sub>11</sub>O<sub>7</sub>Na + Cu<sub>2</sub>O↓ + 3H<sub>2</sub>O',
      reactants: { Glucose: 1, CuOH2: 2, NaOH: 1 }, products: { GluconicAcid: 1, Cu2O: 1, H2O: 3 },
      minTemp: 70, enthalpy: -85.0, rate: 0.3, effects: { precip: 'Cu2O' },
      phenomenon: '加热至 70°C 以上，蓝色氢氧化铜被还原生成鲜艳的砖红色氧化亚铜 (Cu₂O) 沉淀！'
    },
    {
      id: 'cuoh2_thermal_decomp', name: '氢氧化铜受热分解', type: '热分解',
      eqHtml: 'Cu(OH)<sub>2</sub> —(Δ)→ CuO + H<sub>2</sub>O',
      reactants: { CuOH2: 1 }, products: { CuO: 1, H2O: 1 },
      minTemp: 80, enthalpy: +44.0, rate: 0.25, effects: { precip: 'CuO' },
      phenomenon: '加热后，蓝色絮状氢氧化铜脱水分解变为黑色氧化铜固体'
    },
    {
      id: 'cuso4_5h2o_dehydrate', name: '胆矾受热失水变白', type: '热分解',
      eqHtml: 'CuSO<sub>4</sub>·5H<sub>2</sub>O —(Δ)→ CuSO<sub>4</sub>(白) + 5H<sub>2</sub>O(g)↑',
      reactants: { CuSO4_5H2O: 1 }, products: { CuSO4_anhydrous: 1, H2O_g: 5 },
      minTemp: 110, enthalpy: +299.0, rate: 0.22, effects: { gas: 'H2O_g', smoke: 'H2O_g' },
      phenomenon: '蓝色五水硫酸铜晶体受热失去结晶水，冒出白汽并变为白色无水硫酸铜粉末'
    },
    {
      id: 'cuso4_anhydrous_rehydrate', name: '无水硫酸铜遇水变蓝', type: '水化',
      eqHtml: 'CuSO<sub>4</sub>(白) + 5H<sub>2</sub>O → CuSO<sub>4</sub>·5H<sub>2</sub>O (蓝色)',
      reactants: { CuSO4_anhydrous: 1, H2O: 5 }, products: { CuSO4: 1 },
      enthalpy: -78.0, rate: 3.0, effects: {},
      phenomenon: '白色无水硫酸铜遇水立刻恢复天蓝色（检验水的经典方法）'
    },
    {
      id: 'nahco3_thermal_decomp', name: '碳酸氢钠受热分解', type: '热分解',
      eqHtml: '2NaHCO<sub>3</sub> —(Δ)→ Na<sub>2</sub>CO<sub>3</sub> + H<sub>2</sub>O(g)↑ + CO<sub>2</sub>↑',
      reactants: { NaHCO3: 2 }, products: { Na2CO3: 1, H2O_g: 1, CO2: 1 },
      minTemp: 115, enthalpy: +129.0, rate: 0.22, effects: { gas: 'CO2', smoke: 'H2O_g' },
      phenomenon: '小苏打受热分解放出二氧化碳与水蒸气，残留纯碱碳酸钠'
    },
    {
      id: 'kmno4_thermal_decomp', name: '高锰酸钾受热分解制氧', type: '热分解',
      eqHtml: '2KMnO<sub>4</sub> —(Δ)→ K<sub>2</sub>MnO<sub>4</sub> + MnO<sub>2</sub> + O<sub>2</sub>↑',
      reactants: { KMnO4: 2 }, products: { K2MnO4: 1, MnO2: 1, O2: 1 },
      minTemp: 210, enthalpy: +105.0, rate: 0.22, effects: { gas: 'O2' },
      phenomenon: '高锰酸钾受高温分解持续放出纯氧气，残留墨绿锰酸钾与黑色二氧化锰'
    },
    {
      id: 'kclo3_thermal_decomp', name: '氯酸钾催化加热制氧', type: '热分解',
      eqHtml: '2KClO<sub>3</sub> —(MnO<sub>2</sub>, Δ)→ 2KCl + 3O<sub>2</sub>↑',
      reactants: { KClO3: 2 }, products: { KCl: 2, O2: 3 },
      catalyst: ['MnO2'],
      minTemp: 180, enthalpy: -89.4, rate: 0.3, effects: { gas: 'O2' },
      phenomenon: '在二氧化锰催化下加热迅速分解放出大量氧气'
    },
    {
      id: 'caco3_thermal_decomp', name: '高温煅烧石灰石', type: '热分解',
      eqHtml: 'CaCO<sub>3</sub> —(高温)→ CaO + CO<sub>2</sub>↑',
      reactants: { CaCO3: 1 }, products: { CaO: 1, CO2: 1 },
      minTemp: 420, enthalpy: +178.0, rate: 0.14, effects: { gas: 'CO2' },
      phenomenon: '高温下碳酸钙分解放出二氧化碳并转化为生石灰 CaO'
    },

    // ==================== 9. 扩充经典无机、有机、生化、热分解与视觉奇观反应 ====================
    {
      id: 'nh4_cr2o7_volcano', name: '重铬酸铵“化学火山”爆发', type: '热分解',
      eqHtml: '(NH<sub>4</sub>)<sub>2</sub>Cr<sub>2</sub>O<sub>7</sub> —(Δ)→ Cr<sub>2</sub>O<sub>3</sub> + N<sub>2</sub>↑ + 4H<sub>2</sub>O(g)↑',
      reactants: { NH42Cr2O7: 1 }, products: { Cr2O3: 1, N2: 1, H2O_g: 4 },
      minTemp: 150, enthalpy: -315.0, rate: 0.52,
      effects: { gas: 'N2', smoke: 'H2O_g', sparks: true, flameColor: '#f97316', violent: true },
      phenomenon: '橙红色晶体受热剧烈自维持喷发！四射橘红火星、大量氮气蒸汽，并蓬松堆积出翠绿色 Cr₂O₃ 火山灰！'
    },
    {
      id: 'sucrose_h2so4_snake', name: '浓硫酸蔗糖“黑面包”脱水炭化', type: '脱水',
      eqHtml: 'C<sub>12</sub>H<sub>22</sub>O<sub>11</sub> —(浓 H<sub>2</sub>SO<sub>4</sub>)→ 12C↓ + 11H<sub>2</sub>O(g)↑',
      reactants: { Sucrose: 1, H2SO4: 2 }, products: { C: 12, H2O_g: 11, H2SO4: 1, H2O: 1 },
      enthalpy: -240.0, rate: 0.35,
      effects: { gas: 'H2O_g', smoke: 'SO2', violent: true },
      phenomenon: '白砂糖迅速变黄转黑并剧烈放热，涌出大量水蒸气与刺鼻白烟，膨胀生成多孔黑色碳柱！'
    },
    {
      id: 'kmno4_glycerol_fire', name: '高锰酸钾与甘油自燃反应', type: '氧化还原',
      eqHtml: '14KMnO<sub>4</sub> + 4C<sub>3</sub>H<sub>8</sub>O<sub>3</sub> → 7K<sub>2</sub>CO<sub>3</sub> + 7MnO<sub>2</sub> + 5CO<sub>2</sub>↑ + 16H<sub>2</sub>O(g)↑',
      reactants: { KMnO4: 7, Glycerol: 2 }, products: { K2CO3: 3.5, MnO2: 3.5, CO2: 2.5, H2O_g: 8 },
      enthalpy: -920.0, rate: 0.40,
      effects: { gas: 'CO2', smoke: 'H2O_g', sparks: true, flameColor: '#c084fc', violent: true },
      phenomenon: '剧烈氧化还原放热并自动起火，迸发紫白色火焰与滚滚白烟！'
    },
    {
      id: 'luminol_chemiluminescence', name: '鲁米诺化学发光 (冷蓝荧光)', type: '氧化还原',
      eqHtml: '鲁米诺 + 2H<sub>2</sub>O<sub>2</sub> + 2NaOH —(Fe<sup>3+</sup>)→ 3-APA* (蓝荧光) + N<sub>2</sub>↑ + 4H<sub>2</sub>O',
      reactants: { Luminol: 1, H2O2: 2, NaOH: 1 }, products: { LuminolGlow: 1, N2: 1, H2O: 4 },
      catalyst: ['FeCl3', 'K3FeCN6', 'CuSO4'],
      enthalpy: -145.0, rate: 0.65,
      effects: { gas: 'N2', flameColor: '#38bdf8' },
      phenomenon: '刑侦血迹检验同款化学发光！溶液瞬间绽放绚丽的冷蓝色荧光！'
    },
    {
      id: 'nh4hco3_decomp', name: '碳酸氢铵受热完全气化分解', type: '热分解',
      eqHtml: 'NH<sub>4</sub>HCO<sub>3</sub> —(Δ)→ NH<sub>3</sub>↑ + CO<sub>2</sub>↑ + H<sub>2</sub>O(g)↑',
      reactants: { NH4HCO3: 1 }, products: { NH3: 1, CO2: 1, H2O_g: 1 },
      minTemp: 60, enthalpy: +163.0, rate: 0.45,
      effects: { gas: 'NH3', smoke: 'H2O_g' },
      phenomenon: '仅需微热（60°C）即完全分解气化，固体逐渐消失无残渣'
    },
    {
      id: 'hgo_lavoisier_decomp', name: '氧化汞受热分解 (拉瓦锡制氧)', type: '热分解',
      eqHtml: '2HgO —(Δ)→ 2Hg(l) + O<sub>2</sub>↑',
      reactants: { HgO: 2 }, products: { Hg: 2, O2: 1 },
      minTemp: 320, enthalpy: +181.6, rate: 0.18,
      effects: { gas: 'O2', precip: 'Hg' },
      phenomenon: '红色氧化汞粉末受高温分解，底部析出银白色液态水银珠并持续放出纯氧气'
    },
    {
      id: 'li_h2o', name: '金属锂与水反应', type: '置换',
      eqHtml: '2Li + 2H<sub>2</sub>O → 2LiOH + H<sub>2</sub>↑',
      reactants: { Li: 2, H2O: 2 }, products: { LiOH: 2, H2: 1 },
      enthalpy: -445.0, rate: 0.25, effects: { gas: 'H2' },
      phenomenon: '银白金属锂浮于水面持续放出氢气气泡，溶液变为强碱性'
    },
    {
      id: 'ca_h2o', name: '金属钙与水剧烈反应', type: '置换',
      eqHtml: 'Ca + 2H<sub>2</sub>O → Ca(OH)<sub>2</sub> + H<sub>2</sub>↑',
      reactants: { Ca: 1, H2O: 2 }, products: { CaOH2: 1, H2: 1 },
      enthalpy: -414.0, rate: 0.35, effects: { gas: 'H2' },
      phenomenon: '钙粒沉底剧烈冒泡产生大量氢气并放热，溶液转为强碱性石灰水'
    },
    {
      id: 'p2o5_h2o', name: '五氧化二磷剧烈水化制磷酸', type: '水化',
      eqHtml: 'P<sub>2</sub>O<sub>5</sub> + 3H<sub>2</sub>O → 2H<sub>3</sub>PO<sub>4</sub>',
      reactants: { P2O5: 1, H2O: 3 }, products: { H3PO4: 2 },
      enthalpy: -188.0, rate: 1.6, effects: { smoke: 'H2O_g' },
      phenomenon: '白色五氧化二磷遇水发出嘶嘶声剧烈放热冒白汽，转化为强酸性磷酸溶液'
    },
    {
      id: 'sio2_hf', name: '氢氟酸腐蚀二氧化硅 (刻蚀玻璃)', type: '产气',
      eqHtml: 'SiO<sub>2</sub> + 4HF → SiF<sub>4</sub>↑ + 2H<sub>2</sub>O',
      reactants: { SiO2: 1, HF: 4 }, products: { SiF4: 1, H2O: 2 },
      enthalpy: -120.0, rate: 0.35, effects: { gas: 'SiF4', smoke: 'SiF4' },
      phenomenon: '石英砂在氢氟酸中溶解，放出无色四氟化硅白烟气体'
    },
    {
      id: 'cl2_kbr', name: '氯水置换溴化钾中的溴', type: '氧化还原',
      eqHtml: 'Cl<sub>2</sub>(aq) + 2KBr → 2KCl + Br<sub>2</sub>',
      ionicHtml: 'Cl<sub>2</sub> + 2Br<sup>−</sup> → 2Cl<sup>−</sup> + Br<sub>2</sub>',
      reactants: { Cl2_aq: 1, KBr: 2 }, products: { KCl: 2, Br2: 1 },
      enthalpy: -82.0, rate: 4.0, effects: {},
      phenomenon: '无色溴化钾溶液立刻变为橙红色溴水（卤素氧化性 Cl₂ > Br₂）'
    },
    {
      id: 'cl2_ki', name: '氯水置换碘化钾中的碘', type: '氧化还原',
      eqHtml: 'Cl<sub>2</sub>(aq) + 2KI → 2KCl + I<sub>2</sub>',
      ionicHtml: 'Cl<sub>2</sub> + 2I<sup>−</sup> → 2Cl<sup>−</sup> + I<sub>2</sub>',
      reactants: { Cl2_aq: 1, KI: 2 }, products: { KCl: 2, I2: 1 },
      enthalpy: -145.0, rate: 5.0, effects: {},
      phenomenon: '溶液立刻转为棕黄色碘水，遇淀粉瞬间呈深蓝！'
    },
    {
      id: 'br2_ki', name: '溴水置换碘化钾中的碘', type: '氧化还原',
      eqHtml: 'Br<sub>2</sub> + 2KI → 2KBr + I<sub>2</sub>',
      ionicHtml: 'Br<sub>2</sub> + 2I<sup>−</sup> → 2Br<sup>−</sup> + I<sub>2</sub>',
      reactants: { Br2: 1, KI: 2 }, products: { KBr: 2, I2: 1 },
      enthalpy: -63.0, rate: 4.5, effects: {},
      phenomenon: '溴单质将 I⁻ 氧化为棕褐色碘单质（氧化性 Br₂ > I₂）'
    },
    {
      id: 'agno3_kbr', name: '硝酸银与溴化钾淡黄沉淀', type: '沉淀',
      eqHtml: 'AgNO<sub>3</sub> + KBr → AgBr↓ + KNO<sub>3</sub>',
      ionicHtml: 'Ag<sup>+</sup> + Br<sup>−</sup> → AgBr↓',
      reactants: { AgNO3: 1, KBr: 1 }, products: { AgBr: 1, KNO3: 1 },
      enthalpy: -84.0, rate: 9.0, effects: { precip: 'AgBr' },
      phenomenon: '立即析出淡黄色溴化银感光沉淀'
    },
    {
      id: 'agno3_k2cro4', name: '铬酸银砖红色沉淀 (莫尔法终点)', type: '沉淀',
      eqHtml: '2AgNO<sub>3</sub> + K<sub>2</sub>CrO<sub>4</sub> → Ag<sub>2</sub>CrO<sub>4</sub>↓ + 2KNO<sub>3</sub>',
      ionicHtml: '2Ag<sup>+</sup> + CrO<sub>4</sub><sup>2−</sup> → Ag<sub>2</sub>CrO<sub>4</sub>↓',
      reactants: { AgNO3: 2, K2CrO4: 1 }, products: { Ag2CrO4: 1, KNO3: 2 },
      enthalpy: -62.0, rate: 9.0, effects: { precip: 'Ag2CrO4' },
      phenomenon: '柠檬黄色溶液立即析出鲜艳的砖红色铬酸银沉淀'
    },
    {
      id: 'k2cro4_acid_dichromate', name: '铬酸根酸化转重铬酸根', type: '中和',
      eqHtml: '2K<sub>2</sub>CrO<sub>4</sub> + H<sub>2</sub>SO<sub>4</sub> ⇌ K<sub>2</sub>Cr<sub>2</sub>O<sub>7</sub> + K<sub>2</sub>SO<sub>4</sub> + H<sub>2</sub>O',
      ionicHtml: '2CrO<sub>4</sub><sup>2−</sup>(黄) + 2H<sup>+</sup> ⇌ Cr<sub>2</sub>O<sub>7</sub><sup>2−</sup>(橙红) + H<sub>2</sub>O',
      reactants: { K2CrO4: 2, H2SO4: 1 }, products: { K2Cr2O7: 1, K2SO4: 1, H2O: 1 },
      enthalpy: -18.0, rate: 7.0, effects: {},
      phenomenon: '柠檬黄色溶液瞬间转为浓郁橙红色重铬酸钾！'
    },
    {
      id: 'k2cr2o7_base_chromate', name: '重铬酸钾遇碱转回黄色铬酸钾', type: '中和',
      eqHtml: 'K<sub>2</sub>Cr<sub>2</sub>O<sub>7</sub> + 2KOH ⇌ 2K<sub>2</sub>CrO<sub>4</sub> + H<sub>2</sub>O',
      ionicHtml: 'Cr<sub>2</sub>O<sub>7</sub><sup>2−</sup>(橙红) + 2OH<sup>−</sup> ⇌ 2CrO<sub>4</sub><sup>2−</sup>(黄) + H<sub>2</sub>O',
      reactants: { K2Cr2O7: 1, KOH: 2 }, products: { K2CrO4: 2, H2O: 1 },
      enthalpy: -96.0, rate: 7.0, effects: {},
      phenomenon: '橙红色溶液遇强碱瞬间逆转恢复柠檬黄色！'
    },
    {
      id: 'cuso4_na2s', name: '硫酸铜与硫化钠黑色沉淀', type: '沉淀',
      eqHtml: 'CuSO<sub>4</sub> + Na<sub>2</sub>S → CuS↓ + Na<sub>2</sub>SO<sub>4</sub>',
      ionicHtml: 'Cu<sup>2+</sup> + S<sup>2−</sup> → CuS↓',
      reactants: { CuSO4: 1, Na2S: 1 }, products: { CuS: 1, Na2SO4: 1 },
      enthalpy: -145.0, rate: 9.0, effects: { precip: 'CuS' },
      phenomenon: '立刻产生极难溶的漆黑色硫化铜沉淀'
    },
    {
      id: 'pbno32_na2s', name: '硝酸铅与硫化钠黑色沉淀', type: '沉淀',
      eqHtml: 'Pb(NO<sub>3</sub>)<sub>2</sub> + Na<sub>2</sub>S → PbS↓ + 2NaNO<sub>3</sub>',
      ionicHtml: 'Pb<sup>2+</sup> + S<sup>2−</sup> → PbS↓',
      reactants: { PbNO32: 1, Na2S: 1 }, products: { PbS: 1, NaNO3: 2 },
      enthalpy: -138.0, rate: 9.0, effects: { precip: 'PbS' },
      phenomenon: '生成致密黑色硫化铅沉淀'
    },
    {
      id: 'na2s_hcl_h2s', name: '硫化钠与盐酸产生硫化氢气体', type: '产气',
      eqHtml: 'Na<sub>2</sub>S + 2HCl → 2NaCl + H<sub>2</sub>S↑',
      ionicHtml: 'S<sup>2−</sup> + 2H<sup>+</sup> → H<sub>2</sub>S↑',
      reactants: { Na2S: 1, HCl: 2 }, products: { NaCl: 2, H2S: 1 },
      enthalpy: -34.0, rate: 2.5, effects: { gas: 'H2S', smoke: 'H2S' },
      phenomenon: '剧烈冒泡并放出带有臭鸡蛋气味的有毒硫化氢气体'
    },
    {
      id: 'feso4_k3fecn6', name: '硫酸亚铁与赤血盐生成腾氏蓝', type: '络合',
      eqHtml: '3FeSO<sub>4</sub> + 2K<sub>3</sub>[Fe(CN)<sub>6</sub>] → Fe<sub>3</sub>[Fe(CN)<sub>6</sub>]<sub>2</sub>↓ + 3K<sub>2</sub>SO<sub>4</sub>',
      reactants: { FeSO4: 3, K3FeCN6: 2 }, products: { TurnbullBlue: 1, K2SO4: 3 },
      enthalpy: -74.0, rate: 8.5, effects: { precip: 'TurnbullBlue' },
      phenomenon: '立刻生成浓郁深蓝色腾氏蓝沉淀，是 Fe²⁺ 经典灵敏鉴别反应！'
    },
    {
      id: 'niso4_naoh', name: '硫酸镍与氢氧化钠苹果绿沉淀', type: '沉淀',
      eqHtml: 'NiSO<sub>4</sub> + 2NaOH → Ni(OH)<sub>2</sub>↓ + Na<sub>2</sub>SO<sub>4</sub>',
      ionicHtml: 'Ni<sup>2+</sup> + 2OH<sup>−</sup> → Ni(OH)<sub>2</sub>↓',
      reactants: { NiSO4: 1, NaOH: 2 }, products: { NiOH2: 1, Na2SO4: 1 },
      enthalpy: -42.0, rate: 8.5, effects: { precip: 'NiOH2' },
      phenomenon: '产生鲜亮苹果绿色絮状氢氧化镍沉淀'
    },
    {
      id: 'cocl2_hcl_blue', name: '氯化钴配位变色 (粉红转深蓝)', type: '络合',
      eqHtml: '[Co(H<sub>2</sub>O)<sub>6</sub>]<sup>2+</sup>(粉红) + 4HCl ⇌ [CoCl<sub>4</sub>]<sup>2−</sup>(深蓝) + 4H<sup>+</sup> + 6H<sub>2</sub>O',
      reactants: { CoCl2: 1, HCl: 4 }, products: { CoCl4Complex: 1, H2O: 2 },
      enthalpy: +28.0, rate: 6.0, effects: {},
      phenomenon: '粉红色水合钴离子遇浓盐酸瞬间转变为迷人的深蓝色四氯合钴配合物！'
    },
    {
      id: 'fecl3_phenol_purple', name: '氯化铁与苯酚紫色显色', type: '络合',
      eqHtml: 'FeCl<sub>3</sub> + 6C<sub>6</sub>H<sub>5</sub>OH → H<sub>3</sub>[Fe(OC<sub>6</sub>H<sub>5</sub>)<sub>6</sub>] + 3HCl',
      reactants: { FeCl3: 1, Phenol: 3 }, products: { FePhenolComplex: 1, HCl: 3 },
      enthalpy: -24.0, rate: 8.0, effects: {},
      phenomenon: '溶液立即转为深紫色，酚羟基特征显色反应！'
    },
    {
      id: 'fecl3_salicylic_purple', name: '氯化铁与水杨酸紫色显色', type: '络合',
      eqHtml: 'FeCl<sub>3</sub> + C<sub>7</sub>H<sub>6</sub>O<sub>3</sub> → 铁-水杨酸紫络合物 + 3HCl',
      reactants: { FeCl3: 1, SalicylicAcid: 1 }, products: { FePhenolComplex: 1, HCl: 2 },
      enthalpy: -26.0, rate: 8.0, effects: {},
      phenomenon: '水杨酸酚羟基与 Fe³⁺ 瞬间络合呈现绚丽深紫色！'
    },
    {
      id: 'phenol_br2_white', name: '苯酚与浓溴水生成三溴苯酚', type: '沉淀',
      eqHtml: 'C<sub>6</sub>H<sub>5</sub>OH + 3Br<sub>2</sub> → C<sub>6</sub>H<sub>2</sub>Br<sub>3</sub>OH↓ + 3HBr',
      reactants: { Phenol: 1, Br2: 3 }, products: { Tribromophenol: 1, HBr: 3 },
      enthalpy: -115.0, rate: 7.5, effects: { precip: 'Tribromophenol' },
      phenomenon: '橙红色溴水迅速褪色并析出大量白色 2,4,6-三溴苯酚沉淀！'
    },
    {
      id: 'vitc_i2_reduce', name: '维生素 C 瞬间还原碘水褪色', type: '氧化还原',
      eqHtml: 'C<sub>6</sub>H<sub>8</sub>O<sub>6</sub> + I<sub>2</sub> → C<sub>6</sub>H<sub>6</sub>O<sub>6</sub> + 2HI',
      reactants: { AscorbicAcid: 1, I2: 1 }, products: { HI: 2 },
      enthalpy: -58.0, rate: 8.0, effects: {},
      phenomenon: '强还原性维生素 C 使棕黄色碘水瞬间褪至澄清无色！'
    },
    {
      id: 'vitc_starch_i2', name: '维生素 C 还原淀粉-碘褪色', type: '氧化还原',
      eqHtml: 'C<sub>6</sub>H<sub>8</sub>O<sub>6</sub> + 淀粉·I<sub>2</sub> → 淀粉 + C<sub>6</sub>H<sub>6</sub>O<sub>6</sub> + 2HI',
      reactants: { AscorbicAcid: 1, StarchI2: 1 }, products: { Starch: 1, HI: 2 },
      enthalpy: -42.0, rate: 8.0, effects: {},
      phenomenon: '深蓝色淀粉-碘溶液遇维 C 瞬间褪色变无色透明！'
    },
    {
      id: 'haucl4_citrate_nanogold', name: '柠檬酸还原氯金酸合成纳米金', type: '氧化还原',
      eqHtml: '2HAuCl<sub>4</sub> + 柠檬酸 —(Δ)→ 2Au(红宝石纳米金胶体) + CO<sub>2</sub>↑ + 8HCl',
      reactants: { HAuCl4: 2, C6H8O7: 1 }, products: { NanoGold: 2, CO2: 2, HCl: 4 },
      minTemp: 75, enthalpy: -65.0, rate: 0.45, effects: { gas: 'CO2' },
      phenomenon: '加热至 75°C 以上，浅黄氯金酸还原转变为惊艳的酒红色纳米金溶胶（Turkevich 法）！'
    },
    {
      id: 'protein_biuret', name: '蛋白质双缩脲紫红显色反应', type: '络合',
      eqHtml: '蛋白质(肽键) + CuSO<sub>4</sub> + 2NaOH → 紫红色双缩脲络合物',
      reactants: { Protein: 1, CuSO4: 1, NaOH: 2 }, products: { BiuretPurple: 1, Na2SO4: 1 },
      enthalpy: -25.0, rate: 5.5, effects: {},
      phenomenon: '碱性环境下蛋白质肽键与 Cu²⁺ 显出鲜艳的紫红色（生物检验蛋白质标准反应）！'
    },
    {
      id: 'mgo_hcl', name: '氧化镁溶于盐酸', type: '中和',
      eqHtml: 'MgO + 2HCl → MgCl<sub>2</sub> + H<sub>2</sub>O',
      reactants: { MgO: 1, HCl: 2 }, products: { MgCl2: 1, H2O: 1 },
      enthalpy: -148.0, rate: 0.55, effects: {},
      phenomenon: '白色氧化镁粉末溶解并显著放热'
    },
    {
      id: 'zno_hcl', name: '氧化锌溶于盐酸', type: '中和',
      eqHtml: 'ZnO + 2HCl → ZnCl<sub>2</sub> + H<sub>2</sub>O',
      reactants: { ZnO: 1, HCl: 2 }, products: { ZnCl2: 1, H2O: 1 },
      enthalpy: -92.0, rate: 0.45, effects: {},
      phenomenon: '白色氧化锌固体溶于酸得到澄清氯化锌溶液'
    },
    {
      id: 'acetaldehyde_cuoh2', name: '乙醛与新制氢氧化铜共热', type: '氧化还原',
      eqHtml: 'CH<sub>3</sub>CHO + 2Cu(OH)<sub>2</sub> + NaOH —(Δ)→ CH<sub>3</sub>COONa + Cu<sub>2</sub>O↓ + 3H<sub>2</sub>O',
      reactants: { Acetaldehyde: 1, CuOH2: 2, NaOH: 1 }, products: { CH3COONa: 1, Cu2O: 1, H2O: 3 },
      minTemp: 65, enthalpy: -92.0, rate: 0.4, effects: { precip: 'Cu2O' },
      phenomenon: '加热后蓝色氢氧化铜被醛基还原析出砖红色氧化亚铜沉淀！'
    },
    {
      id: 'k2co3_hcl', name: '碳酸钾与盐酸产气', type: '产气',
      eqHtml: 'K<sub>2</sub>CO<sub>3</sub> + 2HCl → 2KCl + H<sub>2</sub>O + CO<sub>2</sub>↑',
      reactants: { K2CO3: 1, HCl: 2 }, products: { KCl: 2, H2O: 1, CO2: 1 },
      enthalpy: -24.0, rate: 1.6, effects: { gas: 'CO2' },
      phenomenon: '迅速冒泡产生大量二氧化碳气体'
    },
    {
      id: 'bano32_h2so4', name: '硝酸钡与硫酸沉淀', type: '沉淀',
      eqHtml: 'Ba(NO<sub>3</sub>)<sub>2</sub> + H<sub>2</sub>SO<sub>4</sub> → BaSO<sub>4</sub>↓ + 2HNO<sub>3</sub>',
      ionicHtml: 'Ba<sup>2+</sup> + SO<sub>4</sub><sup>2−</sup> → BaSO<sub>4</sub>↓',
      reactants: { BaNO32: 1, H2SO4: 1 }, products: { BaSO4: 1, HNO3: 2 },
      enthalpy: -26.0, rate: 9.0, effects: { precip: 'BaSO4' },
      phenomenon: '立即析出白色硫酸钡沉淀'
    }
  ];

  ChemLab.REACTIONS = REACTIONS;
})(window);
