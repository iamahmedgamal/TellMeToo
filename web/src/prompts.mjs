// Prompt packs: original TellMeToo suggestions, written for this product.
// They are always labelled as a suggestion from TellMeToo in the UI —
// never presented as a message from a real person, and picking one only
// fills the draft; the sender edits and sends it themselves.
export const PROMPT_PACKS = [
  {
    id: 'warm',
    label: {ar: 'بداية لطيفة', en: 'A kind start'},
    prompts: {
      ar: [
        'إيه حاجة صغيرة حصلت لك قريب، ولسه بتبتسم لما تفتكرها؟',
        'لو يومك النهارده له عنوان، هيكون إيه؟',
        'إيه أكلة بترجعك على طول لذكرى حلوة؟',
        'مين الشخص اللي وجوده بيهوّن عليك الأيام الصعبة؟',
      ],
      en: [
        'What small thing happened lately that still makes you smile?',
        'If today had a title, what would it be?',
        'Which dish takes you straight back to a good memory?',
        'Whose presence makes hard days easier for you?',
      ],
    },
  },
  {
    id: 'curious',
    label: {ar: 'فضول خفيف', en: 'Light curiosity'},
    prompts: {
      ar: [
        'إيه مهارة نفسك تتعلمها لو الوقت مش مشكلة؟',
        'لو تقدر تزور مكان واحد بكرة، تروح فين وليه؟',
        'إيه رأي غيّرته مع الوقت، وبقيت مبسوط إنك غيّرته؟',
        'إيه حاجة الناس بتفتكرها عنك وهي مش دقيقة؟',
      ],
      en: [
        'What skill would you learn if time were no object?',
        'If you could visit one place tomorrow, where and why?',
        'Which opinion did you change over time — and glad you did?',
        'What do people assume about you that is not quite true?',
      ],
    },
  },
  {
    id: 'softer',
    label: {ar: 'كلام يطبطب', en: 'A softer note'},
    prompts: {
      ar: [
        'إيه كلمة كنت محتاج تسمعها الفترة دي؟',
        'لو تقدر تبعت رسالة لنفسك من سنة، تقول إيه؟',
        'إيه خطوة صغيرة عملتها وفرقت معاك أكتر ما توقعت؟',
        'تحب الناس تسألك عن إيه بدل ما تفترض؟',
      ],
      en: [
        'What is one thing you needed to hear lately?',
        'If you could message yourself from a year ago, what would you say?',
        'What small step made a bigger difference than you expected?',
        'What would you rather people ask you than assume?',
      ],
    },
  },
];

export const promptPackLabel = (pack, lang) => pack?.label?.[lang === 'en' ? 'en' : 'ar'] || '';
export const promptPackPrompts = (pack, lang) => pack?.prompts?.[lang === 'en' ? 'en' : 'ar'] || [];
