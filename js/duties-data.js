/* ==========================================================================
   SSLG · duties-data.js
   Text of Article X, "Duties and Functions of Learner Government Officers",
   from the Constitution and By-Laws of the SSLG.

   To change anything, edit the text between the quotation marks.
   One duty = one line inside `duties: [ ... ]`. The numbers (1.1, 1.2 ...) are added automatically.
   `match` finds the current officer(s) in the ROSTER tab by their position name, so each
   section shows who holds the office today.
   ========================================================================== */
window.SSLG_DUTIES = {
  article: 'Article X',
  title: 'Duties and Functions of Learner Government Officers',
  source: 'Constitution and By-Laws of the Supreme Secondary Learner Government',
  sections: [
    {
      title: 'President',
      match: 'president', exclude: 'vice',
      intro: 'The President shall be the chief executive officer of the SELG/SSLG. He/she shall have the following duties:',
      duties: [
        'facilitate, through his/her leadership and good governance, the efficient and effective overall operations of the SELG/SSLG;',
        'represent the learners on official functions or in any learner-related activities on or off the campus;',
        'call and preside over all meetings and/or may designate another officer to preside over a specific meeting;',
        'serve as an ex-officio member of all created Ad-Hoc Committees;',
        'enforce this Constitution and By-Laws, and other rules and policies that may be promulgated;',
        'sign all the official minutes, project proposals, resolutions, correspondences, and other official documents of the SELG/SSLG;',
        'represent the SELG/SSLG or designate his/her representative for any external or internal affairs/functions;',
        'head the Coordinating Council composed of different registered student organizations;',
        'lead in implementing SELG/SSLG mandated, recommended, and initiated PPAs;',
        'create and/or dissolve Ad Hoc Committees as necessary for the efficiency of operations of the SELG/SSLG. The Chairperson of which shall be appointed by the SELG/SSLG President;',
        'conduct a State of the Learner Government Address (SOLGA) during the first and last quarter of the school year;',
        'turn over his/her responsibilities to the Vice President or to the officer next in rank in case of his/her absence; and',
        'perform other functions inherent and incidental to his/her office.',
      ],
    },
    {
      title: 'Vice-President',
      match: 'vice',
      intro: 'The Vice-President shall have the following duties:',
      duties: [
        'assist the President in all matters where his/her assistance is necessary;',
        'assume the Office of the President should the position become vacant;',
        'supervise members in planning and arranging meetings or programs of activities;',
        'serve as Chairperson of the Internal Affairs Committee; and',
        'perform other duties assigned by the SELG/SSLG President in case of his/her absence.',
      ],
    },
    {
      title: 'Secretary',
      match: 'secretary',
      intro: 'The Secretary shall have the following duties:',
      duties: [
        'keep accurate records of the minutes and document proceedings in every meeting;',
        'prepare and provide documentation and reports for every implemented and initiated PPA to be submitted to the School Head;',
        'prepare all notices of SELG/SSLG meetings;',
        'serve as Chairperson of the Secretariat Committee; and',
        'perform other duties assigned by the majority of the SELG/SSLG officers.',
      ],
    },
    {
      title: 'Treasurer',
      match: 'treasurer',
      intro: 'The Treasurer shall have the following duties:',
      duties: [
        'prepare regularly the financial reports of the SELG/SSLG and safe keep all documents for transparency and accountability;',
        'serve as the disbursing officer of all the SELG/SSLG’s funds;',
        'prepare the annual budget of the SELG/SSLG;',
        'serve as the Chairperson of the Finance Committee; and',
        'perform other duties assigned by the majority of the SELG/SSLG officers.',
      ],
    },
    {
      title: 'Auditor',
      match: 'auditor',
      intro: 'The Auditor shall have the following duties:',
      duties: [
        'verify the legitimacy of the disbursement of SELG/SSLG funds and certify the correctness of the financial reports;',
        'audit and submit reports of all expenditures of the SELG/SSLG funds;',
        'assist the Treasurer in preparing financial reports;',
        'act as the co-chairperson of the Finance Committee; and',
        'perform other duties assigned by the majority of the SELG/SSLG officers.',
      ],
    },
    {
      title: 'Public Information Officer (PIO)',
      match: 'public information|\\bpio\\b',
      intro: 'The Public Information Officer (PIO) shall have the following duties:',
      duties: [
        'disseminate and promote the thrusts and objectives of the SELG/SSLG;',
        'build and maintain a credible image for the SELG/SSLG;',
        'spearhead in the promotion of SELG/SSLG PPAs and DepEd Core Values;',
        'publish activities, accomplishment reports, and updates through the SELG/SSLG Bulletin Board, press releases and social media;',
        'serve as the Chairperson of the Public Relations Committee; and',
        'perform other duties assigned by the majority of the SELG/SSLG officers.',
      ],
    },
    {
      title: 'Protocol Officer',
      match: 'protocol',
      intro: 'The Protocol Officer shall have the following duties:',
      duties: [
        'assist the presiding officer in enforcing proper decorum during the meetings;',
        'assist in maintaining peace and order within the premises of the school, if necessary;',
        'act as Chief Sergeants-At-Arms of subordinate organizations and classes;',
        'serve as the chairperson of the Learners’ Welfare Committee and appoint its members; and',
        'perform other duties assigned by the majority of the SELG/SSLG officers.',
      ],
    },
    {
      title: 'Grade Level Representative(s)',
      match: 'representative',
      intro: 'The Grade Level Representative(s) shall have the following duties:',
      duties: [
        'represent his/her grade level in all the meetings of the SELG/SSLG;',
        'Grades 11 and 12 representatives shall create a mechanism to ensure all concerns and issues in respective grade levels, as well as strands and tracks, are raised and addressed;',
        'serve as liaison to respective grade levels on updates and directives from SELG/SSLG;',
        'assist in the effective implementation of the SELG/SSLG PPAs; and',
        'perform other duties assigned by the majority of the SELG/SSLG officers.',
      ],
    },
  ],
};
