// Home People roster. Bios are Gary's wording from 4 Dec 2026, verbatim.

export type TeamMember = {
  name: string;
  role: string;
  bio: readonly string[];
  portrait: {
    avif: string;
    webp: string;
    jpg: string;
  };
};

export const team: readonly TeamMember[] = [
  {
    name: 'Kevin Dagher',
    role: 'CEO',
    bio: [
      'Kevin Dagher is CEO of CedarGrowth and of Cedarland Development Group in Buffalo, NY. He holds a B.A. in Urban Planning from SUNY Buffalo and focuses on turning underused urban space into community assets.',
      "Centered on Buffalo's Broadway area, his work drives ongoing revitalization through investment and partnerships. At CedarGrowth, he leads facility development, social equity programs, inclusive hiring, and job creation.",
    ],
    portrait: {
      avif: '/media/team/kevin-dagher.avif',
      webp: '/media/team/kevin-dagher.webp',
      jpg: '/media/team/kevin-dagher.jpg',
    },
  },
  {
    name: 'Dr. Fadi Dagher',
    role: 'President',
    bio: [
      'Dr. Fadi Dagher is a Buffalo-based physician, entrepreneur, and real estate developer. After 17 years in organ transplantation and surgical care, he turned his focus to building systems that support long-term health, economic opportunity, and innovation in underserved regions.',
      'In 2015 he founded Cedarland Development Group to fuel Buffalo\'s resurgence through thoughtful investment and inclusive urban development. Its portfolio now spans over 1,000,000 square feet of residential, commercial, and mixed-use property.',
      "He founded CedarGrowth to study plant compounds through a clinical, science-first lens. As President, he guides CedarGrowth's strategy, partnerships, and development across New York State.",
    ],
    portrait: {
      avif: '/media/team/fadi-dagher.avif',
      webp: '/media/team/fadi-dagher.webp',
      jpg: '/media/team/fadi-dagher.jpg',
    },
  },
  {
    name: 'Thomas Rosengren',
    role: 'Chief Technical Advisor',
    bio: [
      'With a dual background in chemistry and materials science, Thomas Rosengren brings over two decades of experience in advanced manufacturing, biopharma, and regulated industries.',
      'He has led multimillion-dollar projects with NASA, the Department of Defense, and private-sector innovators, translating complex science into scalable, compliant operations. He founded Masterkemist GMP Consulting, served as CTO of Alchemy 29, and was CTO of Flower One in Las Vegas, where he pioneered precision extraction and digital quality systems.',
      'As Chief Technical Advisor of CedarGrowth, he leads extraction, solventless processing, and quality systems.',
    ],
    portrait: {
      avif: '/media/team/thomas-rosengren.avif',
      webp: '/media/team/thomas-rosengren.webp',
      jpg: '/media/team/thomas-rosengren.jpg',
    },
  },
] as const;
