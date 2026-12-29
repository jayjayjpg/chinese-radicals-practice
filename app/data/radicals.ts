/**
 * The 214 Kangxi radicals, in Kangxi order, as they are written, read and
 * understood in mainland Standard Chinese (Putonghua).
 *
 * Checked against Wiktionary (en.wiktionary.org, December 2026), Mandarin
 * readings only:
 * - `character` is the mainland standard form (见 for the Kangxi radical 見,
 *   草 for 艸); `kangxi` keeps the radical's Kangxi form.
 * - `pinyin`, `tone` and `meaning` are the radical's own reading and
 *   meaning (厂 hǎn "cliff"). Where the character, as an everyday word,
 *   means something else or is read differently (厂 chǎng "factory"),
 *   that is listed under `alternatives`.
 */
export interface Radical {
  /** Kangxi radical number, 1–214. */
  number: number;
  /**
   * The mainland standard character, as a CJK Unified Ideograph (not the
   * Kangxi Radicals block). Two radicals can share it: 鬥 is simplified to
   * 斗, the same character as radical 68.
   */
  character: string;
  /** The Kangxi radical form; the same as `character` for most radicals. */
  kangxi: string;
  /**
   * Other modern forms: the radical as a component (亻 for 人, 讠 for 言),
   * or the Kangxi form's other mainland spelling (艹 for 艸).
   */
  variants: readonly Variant[];
  /** Tone-marked pinyin of the radical's reading, e.g. "zhǔ". */
  pinyin: string;
  tone: 1 | 2 | 3 | 4;
  /** What the radical means (儿 "legs", 厂 "cliff"). */
  meaning: string;
  /**
   * Other meanings of the character as a word, with their Standard Mandarin
   * reading, which may be the radical's own (儿 ér "child") or not (厂 chǎng
   * "factory").
   */
  alternatives: readonly Alternative[];
  /**
   * What speech synthesis should read aloud if the reference clip cannot be
   * played. Rare radicals, and characters with several readings, are read as
   * a common character with exactly the same syllable and tone (斗 dòu → 豆).
   */
  say: string;
}

export interface Variant {
  form: string;
  /** Where the form is used, if that tells it apart (阝 on the left is 阜). */
  note?: string;
}

export interface Alternative {
  /** Tone-marked pinyin; a neutral tone has no mark (bo in 萝卜). */
  pinyin: string;
  meaning: string;
}

interface Extra {
  /** Mainland form, if it differs from the Kangxi form. */
  is?: string;
  /** A form, or [form, note]. */
  variants?: (string | [string, string])[];
  /** Alternatives as [pinyin, meaning] pairs. */
  also?: [string, string][];
  say?: string;
}

type Row = [string, string, Radical['tone'], string, Extra?];

// prettier-ignore
const ROWS: Row[] = [
  ['一', 'yī', 1, 'one; single; whole'],
  ['丨', 'gǔn', 3, 'vertical line', { say: '滚' }],
  ['丶', 'zhǔ', 3, 'dot', { say: '主' }],
  ['丿', 'piě', 3, 'left-falling stroke', { say: '苤' }],
  ['乙', 'yǐ', 3, 'second (of the ten Heavenly Stems); B', { variants: ['乚'] }],
  ['亅', 'jué', 2, 'hook', { say: '决' }],
  ['二', 'èr', 4, 'two; second'],
  ['亠', 'tóu', 2, 'lid (only as a radical)', { say: '头' }],
  ['人', 'rén', 2, 'person; people', { variants: ['亻'] }],
  ['儿', 'ér', 2, 'legs', { also: [['ér', 'child; son; -r suffix']] }],
  ['入', 'rù', 4, 'to enter; to join'],
  ['八', 'bā', 1, 'eight', { variants: ['丷'] }],
  ['冂', 'jiōng', 1, 'down box', { also: [['jiōng', 'outskirts (archaic)']], say: '扃' }],
  ['冖', 'mì', 4, 'cover', { say: '密' }],
  ['冫', 'bīng', 1, 'ice (radical form of 冰)', { say: '冰' }],
  ['几', 'jī', 1, 'small table', { also: [['jǐ', 'how many; a few; several'], ['jī', 'almost (几乎)']], say: '机' }],
  ['凵', 'kǎn', 3, 'open box', { also: [['kǎn', 'pit (old form of 坎)'], ['qiǎn', 'to open the mouth (archaic)']], say: '砍' }],
  ['刀', 'dāo', 1, 'knife; blade', { variants: ['刂', '⺈'] }],
  ['力', 'lì', 4, 'strength; power; force'],
  ['勹', 'bāo', 1, 'to wrap (old form of 包)', { say: '包' }],
  ['匕', 'bǐ', 3, 'spoon; dagger'],
  ['匚', 'fāng', 1, 'right open box', { also: [['fāng', 'box-like container']], say: '方' }],
  ['匸', 'xì', 4, 'hiding enclosure', { also: [['xì', 'to hide (archaic)']], say: '细' }],
  ['十', 'shí', 2, 'ten'],
  ['卜', 'bǔ', 3, 'to divine; to foretell', { also: [['bo', 'in 萝卜 luóbo, radish']] }],
  ['卩', 'jié', 2, 'seal; tally (old form of 节)', { variants: ['㔾'], say: '洁' }],
  ['厂', 'hǎn', 3, 'cliff', { also: [['chǎng', 'factory; plant; works'], ['ān', 'hut (in names, = 庵)']], say: '喊' }],
  ['厶', 'sī', 1, 'private (old form of 私)', { say: '丝' }],
  ['又', 'yòu', 4, 'again; also; both … and …'],
  ['口', 'kǒu', 3, 'mouth; opening'],
  ['囗', 'wéi', 2, 'enclosure (old form of 围)', { also: [['guó', 'country (old form of 国)']], say: '围' }],
  ['土', 'tǔ', 3, 'earth; soil; local'],
  ['士', 'shì', 4, 'scholar; soldier; -ist (e.g. 护士 nurse)'],
  ['夂', 'zhǐ', 3, 'go', { also: [['zhǐ', 'to follow behind (archaic)']], say: '纸' }],
  ['夊', 'suī', 1, 'to go slowly (archaic)', { say: '虽' }],
  ['夕', 'xī', 1, 'evening; dusk'],
  ['大', 'dà', 4, 'big; large; great', { also: [['dài', 'in 大夫 dàifu, doctor']] }],
  ['女', 'nǚ', 3, 'woman; female; daughter', { also: [['rǔ', 'you (literary, = 汝)']] }],
  ['子', 'zǐ', 3, 'child; son; seed', { also: [['zi', 'noun suffix (桌子 zhuōzi, table)']] }],
  ['宀', 'mián', 2, 'roof (only as a radical)', { say: '棉' }],
  ['寸', 'cùn', 4, 'cun (Chinese inch, about 3.3 cm); tiny'],
  ['小', 'xiǎo', 3, 'small; little; young', { variants: ['⺌'] }],
  ['尢', 'wāng', 1, 'lame', { variants: ['尣'], say: '汪' }],
  ['尸', 'shī', 1, 'corpse'],
  ['屮', 'chè', 4, 'sprout', { also: [['cǎo', 'grass (old form of 草)']], say: '彻' }],
  ['山', 'shān', 1, 'mountain; hill'],
  ['巛', 'chuān', 1, 'river; Sichuan (short for 四川)', { is: '川' }],
  ['工', 'gōng', 1, 'work; worker; industry'],
  ['己', 'jǐ', 3, 'self; oneself'],
  ['巾', 'jīn', 1, 'towel; cloth; scarf'],
  ['干', 'gān', 1, 'shield', { also: [['gān', 'dry; to concern'], ['gàn', 'to do; to work; trunk']] }],
  ['幺', 'yāo', 1, 'tiny; youngest; one (when saying numbers)', { say: '腰' }],
  ['广', 'yǎn', 3, 'shelter on a cliff', { also: [['guǎng', 'wide; broad; vast'], ['ān', 'hut (in names, = 庵)']], say: '眼' }],
  ['廴', 'yǐn', 3, 'long stride', { say: '引' }],
  ['廾', 'gǒng', 3, 'two hands (old form of 拱)', { say: '巩' }],
  ['弋', 'yì', 4, 'to shoot with a corded arrow', { say: '亿' }],
  ['弓', 'gōng', 1, 'bow'],
  ['彐', 'jì', 4, 'pig’s snout', { variants: ['彑'], say: '记' }],
  ['彡', 'shān', 1, 'bristle; hair', { say: '衫' }],
  ['彳', 'chì', 4, 'step with the left foot', { say: '翅' }],
  ['心', 'xīn', 1, 'heart; mind; centre', { variants: ['忄', '⺗'] }],
  ['戈', 'gē', 1, 'dagger-axe; halberd'],
  ['戶', 'hù', 4, 'household; door; (bank) account', { is: '户' }],
  ['手', 'shǒu', 3, 'hand; expert', { variants: ['扌'] }],
  ['支', 'zhī', 1, 'to support; branch; measure word for troops, songs, pens'],
  ['攴', 'pū', 1, 'to tap; to rap', { variants: ['攵'], say: '扑' }],
  ['文', 'wén', 2, 'writing; language; culture'],
  ['斗', 'dǒu', 3, 'dou (a dry measure); dipper; cup-shaped thing', { also: [['dòu', 'to fight (radical 191 鬥)']], say: '抖' }],
  ['斤', 'jīn', 1, 'jin (500 g); axe'],
  ['方', 'fāng', 1, 'square; direction; side; method'],
  ['无', 'wú', 2, 'not to have; without; no', { also: [['mó', 'in 南无 nāmó (Buddhist invocation)']] }],
  ['日', 'rì', 4, 'sun; day'],
  ['曰', 'yuē', 1, 'to say; to be called (literary)'],
  ['月', 'yuè', 4, 'moon; month'],
  ['木', 'mù', 4, 'tree; wood; numb'],
  ['欠', 'qiàn', 4, 'to owe; to lack; to yawn'],
  ['止', 'zhǐ', 3, 'to stop; only'],
  ['歹', 'dǎi', 3, 'death; bones', { also: [['dǎi', 'bad; evil']] }],
  ['殳', 'shū', 1, 'shu (an ancient pole weapon)', { say: '书' }],
  ['毋', 'wú', 2, 'do not (literary)', { say: '吴' }],
  ['比', 'bǐ', 3, 'to compare; than; ratio'],
  ['毛', 'máo', 2, 'hair; fur; feather; mao (0.1 yuan)'],
  ['氏', 'shì', 4, 'clan; family name; née', { also: [['zhī', 'in 月氏 Yuèzhī, an ancient people']] }],
  ['气', 'qì', 4, 'air; gas; breath; anger'],
  ['水', 'shuǐ', 3, 'water', { variants: ['氵', '氺'] }],
  ['火', 'huǒ', 3, 'fire', { variants: ['灬'] }],
  ['爪', 'zhǎo', 3, 'claw; talon', { variants: ['爫'], also: [['zhuǎ', 'claw; paw (colloquial: 爪子 zhuǎzi)']], say: '找' }],
  ['父', 'fù', 4, 'father', { also: [['fǔ', 'old man (literary)']] }],
  ['爻', 'yáo', 2, 'line of an I Ching hexagram', { say: '摇' }],
  ['爿', 'qiáng', 2, 'split wood', { variants: ['丬'], also: [['pán', 'measure word for shops and fields (dialect)']], say: '墙' }],
  ['片', 'piàn', 4, 'slice; flake; film; tablet', { also: [['piān', 'in 相片儿, 唱片儿 (colloquial)']] }],
  ['牙', 'yá', 2, 'tooth'],
  ['牛', 'niú', 2, 'cow; ox; awesome (slang)', { variants: ['牜'] }],
  ['犬', 'quǎn', 3, 'dog', { variants: ['犭'] }],
  ['玄', 'xuán', 2, 'profound; mysterious; black'],
  ['玉', 'yù', 4, 'jade', { variants: ['王'] }],
  ['瓜', 'guā', 1, 'melon; gourd'],
  ['瓦', 'wǎ', 3, 'tile; earthenware; watt', { also: [['wà', 'to tile (a roof)']] }],
  ['甘', 'gān', 1, 'sweet; willingly'],
  ['生', 'shēng', 1, 'to be born; life; raw; student'],
  ['用', 'yòng', 4, 'to use'],
  ['田', 'tián', 2, 'field; farmland'],
  ['疋', 'pǐ', 3, 'bolt of cloth (= 匹)', { also: [['shū', 'foot (the radical’s original meaning)']], say: '匹' }],
  ['疒', 'nè', 4, 'sickness (only as a radical)', { say: '讷' }],
  ['癶', 'bō', 1, 'footsteps', { say: '波' }],
  ['白', 'bái', 2, 'white; clear; in vain; free of charge'],
  ['皮', 'pí', 2, 'skin; leather; naughty'],
  ['皿', 'mǐn', 3, 'dish; vessel'],
  ['目', 'mù', 4, 'eye; item; list'],
  ['矛', 'máo', 2, 'spear'],
  ['矢', 'shǐ', 3, 'arrow; to vow'],
  ['石', 'shí', 2, 'stone; rock', { also: [['dàn', 'dan (an old unit of dry measure)']] }],
  ['示', 'shì', 4, 'spirit; altar', { variants: ['礻'], also: [['shì', 'to show; to indicate']] }],
  ['禸', 'róu', 2, 'animal track', { say: '柔' }],
  ['禾', 'hé', 2, 'grain; rice plant'],
  ['穴', 'xué', 2, 'cave; hole; acupoint'],
  ['立', 'lì', 4, 'to stand; to set up'],
  ['竹', 'zhú', 2, 'bamboo', { variants: ['⺮'] }],
  ['米', 'mǐ', 3, 'rice; metre'],
  ['糸', 'mì', 4, 'fine silk', { variants: ['纟'], also: [['sī', 'silk (old form of 丝)']], say: '蜜' }],
  ['缶', 'fǒu', 3, 'earthen jar'],
  ['网', 'wǎng', 3, 'net; web; the internet', { variants: ['罒'] }],
  ['羊', 'yáng', 2, 'sheep; goat'],
  ['羽', 'yǔ', 3, 'feather; wing'],
  ['老', 'lǎo', 3, 'old; always; very', { variants: ['耂'] }],
  ['而', 'ér', 2, 'and; but; yet'],
  ['耒', 'lěi', 3, 'plough', { say: '磊' }],
  ['耳', 'ěr', 3, 'ear'],
  ['聿', 'yù', 4, 'writing brush (old form of 笔)', { say: '玉' }],
  ['肉', 'ròu', 4, 'meat; flesh', { variants: ['月'] }],
  ['臣', 'chén', 2, 'minister; official; subject'],
  ['自', 'zì', 4, 'self; from; since'],
  ['至', 'zhì', 4, 'to arrive; to; until; most'],
  ['臼', 'jiù', 4, 'mortar', { say: '旧' }],
  ['舌', 'shé', 2, 'tongue'],
  ['舛', 'chuǎn', 3, 'to go against; error; mishap (literary)', { say: '喘' }],
  ['舟', 'zhōu', 1, 'boat'],
  ['艮', 'gèn', 4, 'stopping', { also: [['gèn', 'Gen (the mountain trigram)'], ['gěn', 'blunt; tough, chewy (dialect)']], say: '亘' }],
  ['色', 'sè', 4, 'colour; look; beauty', { also: [['shǎi', 'colour (colloquial: 掉色 diàoshǎi)']], say: '瑟' }],
  ['艸', 'cǎo', 3, 'grass; straw; draft', { is: '草', variants: ['艹'] }],
  ['虍', 'hū', 1, 'tiger stripes', { say: '呼' }],
  ['虫', 'chóng', 2, 'insect; bug; worm'],
  ['血', 'xuè', 4, 'blood', { also: [['xiě', 'blood (colloquial, on its own: 流血了 liú xiě le)']], say: '谑' }],
  ['行', 'xíng', 2, 'to walk; to go; OK; capable', { also: [['háng', 'row; line of business; firm (银行)']], say: '形' }],
  ['衣', 'yī', 1, 'clothes; garment', { variants: ['衤'], also: [['yì', 'to wear (literary)']] }],
  ['襾', 'yà', 4, 'to cover', { variants: ['覀'], say: '亚' }],
  ['見', 'jiàn', 4, 'to see; to meet', { is: '见', also: [['xiàn', 'to appear (literary, = 现)']] }],
  ['角', 'jiǎo', 3, 'horn; corner; angle; jiao (0.1 yuan)', { also: [['jué', 'role (角色 juésè)']], say: '脚' }],
  ['言', 'yán', 2, 'speech; word; to say', { variants: ['讠'] }],
  ['谷', 'gǔ', 3, 'valley; grain', { also: [['yù', 'in 吐谷浑 Tǔyùhún, an ancient people']] }],
  ['豆', 'dòu', 4, 'bean; pea'],
  ['豕', 'shǐ', 3, 'pig'],
  ['豸', 'zhì', 4, 'badger', { also: [['zhì', 'legless insect; beast of prey']], say: '志' }],
  ['貝', 'bèi', 4, 'shell; cowrie', { is: '贝' }],
  ['赤', 'chì', 4, 'red; bare'],
  ['走', 'zǒu', 3, 'run', { also: [['zǒu', 'to walk; to go; to leave']] }],
  ['足', 'zú', 2, 'foot; enough', { variants: ['⻊'] }],
  ['身', 'shēn', 1, 'body; oneself'],
  ['車', 'chē', 1, 'vehicle; car', { is: '车', also: [['jū', 'chariot (Chinese chess piece)']] }],
  ['辛', 'xīn', 1, 'bitter', { also: [['xīn', 'spicy; toilsome; eighth Heavenly Stem']] }],
  ['辰', 'chén', 2, 'time; day; fifth Earthly Branch'],
  ['辵', 'chuò', 4, 'to walk (only as a radical)', { variants: ['辶'], say: '辍' }],
  ['邑', 'yì', 4, 'city; town', { variants: [['阝', 'on the right']] }],
  ['酉', 'yǒu', 3, 'tenth Earthly Branch; wine vessel'],
  ['釆', 'biàn', 4, 'to distinguish', { say: '变' }],
  ['里', 'lǐ', 3, 'inside; li (500 m); neighbourhood'],
  ['金', 'jīn', 1, 'gold; metal; money', { variants: ['钅'] }],
  ['長', 'cháng', 2, 'long; length', { is: '长', also: [['zhǎng', 'to grow; elder; head (of an organisation)']], say: '常' }],
  ['門', 'mén', 2, 'door; gate', { is: '门' }],
  ['阜', 'fù', 4, 'mound; abundant', { variants: [['阝', 'on the left']] }],
  ['隶', 'lì', 4, 'slave; to be subordinate to; clerical script', { say: '利' }],
  ['隹', 'zhuī', 1, 'short-tailed bird', { say: '追' }],
  ['雨', 'yǔ', 3, 'rain', { also: [['yù', 'to rain; to fall (literary)']] }],
  ['青', 'qīng', 1, 'blue-green; green; young'],
  ['非', 'fēi', 1, 'not; wrong; Africa (short for 非洲)'],
  ['面', 'miàn', 4, 'face; surface; side; flour; noodles'],
  ['革', 'gé', 2, 'leather; to reform; to expel', { also: [['jí', 'critically ill (literary)']] }],
  ['韋', 'wéi', 2, 'tanned leather', { is: '韦', say: '维' }],
  ['韭', 'jiǔ', 3, 'garlic chives', { say: '酒' }],
  ['音', 'yīn', 1, 'sound; note; tone'],
  ['頁', 'yè', 4, 'head; leaf', { is: '页', also: [['yè', 'page']], say: '夜' }],
  ['風', 'fēng', 1, 'wind; style; custom', { is: '风' }],
  ['飛', 'fēi', 1, 'to fly', { is: '飞' }],
  ['食', 'shí', 2, 'to eat; food', { variants: ['饣'], also: [['sì', 'to feed (literary)']] }],
  ['首', 'shǒu', 3, 'head; first; leader; measure word for songs and poems'],
  ['香', 'xiāng', 1, 'fragrant; delicious; incense'],
  ['馬', 'mǎ', 3, 'horse', { is: '马' }],
  ['骨', 'gǔ', 3, 'bone', { also: [['gū', 'in 骨朵 gūduo, flower bud']] }],
  ['高', 'gāo', 1, 'tall; high'],
  ['髟', 'biāo', 1, 'long hair', { say: '标' }],
  ['鬥', 'dòu', 4, 'to fight; to struggle', { is: '斗', also: [['dǒu', 'dipper; dou measure (radical 68)']], say: '豆' }],
  ['鬯', 'chàng', 4, 'sacrificial wine', { say: '唱' }],
  ['鬲', 'lì', 4, 'li (an ancient three-legged cauldron)', { also: [['gé', 'a surname']], say: '历' }],
  ['鬼', 'guǐ', 3, 'ghost; devil; sly'],
  ['魚', 'yú', 2, 'fish', { is: '鱼' }],
  ['鳥', 'niǎo', 3, 'bird', { is: '鸟' }],
  ['鹵', 'lǔ', 3, 'salt; brine; to stew in soy sauce', { is: '卤', say: '鲁' }],
  ['鹿', 'lù', 4, 'deer'],
  ['麥', 'mài', 4, 'wheat; barley', { is: '麦' }],
  ['麻', 'má', 2, 'hemp; numb; pockmarked'],
  ['黃', 'huáng', 2, 'yellow', { is: '黄' }],
  ['黍', 'shǔ', 3, 'broomcorn millet'],
  ['黑', 'hēi', 1, 'black; dark; illegal'],
  ['黹', 'zhǐ', 3, 'embroidery; needlework', { say: '指' }],
  ['黽', 'měng', 3, 'frog', { is: '黾', also: [['mǐn', 'to strive (in 黾勉 mǐnmiǎn)']], say: '猛' }],
  ['鼎', 'dǐng', 3, 'ding (an ancient bronze cauldron)'],
  ['鼓', 'gǔ', 3, 'drum; to beat; to rouse'],
  ['鼠', 'shǔ', 3, 'mouse; rat'],
  ['鼻', 'bí', 2, 'nose'],
  ['齊', 'qí', 2, 'even; neat; together', { is: '齐', say: '旗' }],
  ['齒', 'chǐ', 3, 'tooth', { is: '齿' }],
  ['龍', 'lóng', 2, 'dragon', { is: '龙' }],
  ['龜', 'guī', 1, 'tortoise; turtle', { is: '龟', also: [['jūn', 'to crack (龟裂 jūnliè)'], ['qiū', 'in 龟兹 Qiūcí, an ancient kingdom']], say: '归' }],
  ['龠', 'yuè', 4, 'yue (an ancient flute)', { say: '越' }],
];

export const RADICALS: readonly Radical[] = ROWS.map(
  ([kangxi, pinyin, tone, meaning, extra = {}], i) => {
    const character = extra.is ?? kangxi;
    return {
      number: i + 1,
      character,
      kangxi,
      variants: (extra.variants ?? []).map((v) =>
        typeof v === 'string' ? { form: v } : { form: v[0], note: v[1] },
      ),
      pinyin,
      tone,
      meaning,
      alternatives: (extra.also ?? []).map(([p, m]) => ({
        pinyin: p,
        meaning: m,
      })),
      say: extra.say ?? character,
    };
  },
);
