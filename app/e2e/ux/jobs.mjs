export default [
  { id: 'T1', ask: "Backstage keeps telling me I still owe answers for the Saskatchewan tour. Get to where I can answer the ones I haven't done.",
    done: { screens: ['tour'], see: "Canora[\\s\\S]*\\[button: In for run 6\\][\\s\\S]*\\[button: Can't do run 6\\]" } , path: [['click', 'Answer run 6']] },
  { id: 'T2', ask: "My boss asked if I'm free Friday April 7, 2028. Find out whether I've told the band I'm doing the Saskatchewan show that day.",
    done: { screens: ['gig', 'tour', 'gigs'], see: 'Preeceville[\\s\\S]{0,700}Your answer for run 6, all 3 shows:\\s*Not answered|Preeceville[^\\n]{0,40}[Nn]ot answered' } , path: [['click', 'Answer run 6']] },
  { id: 'T3', ask: "I said I'm in for the March Saskatchewan trip, but I can't do the La Ronge show on March 24 anymore. Get to where I can tell the band.",
    done: { screens: ['gig', 'tour'], see: "La Ronge[\\s\\S]*\\[button: Can't do run 5\\]" } , path: [['scroll', 'down'], ['click', 'Run 5']] },
  { id: 'T4', ask: 'For the Estevan show on the Saskatchewan tour: what day would I have to leave, and how long is the drive?',
    done: { screens: ['tour', 'gig'], see: 'Away Thu Mar 2[\\s\\S]{0,300}Edmonton → Estevan · 987 km · 12–12.5 h' } , path: [['scroll', 'down'], ['click', 'Run 4']] },
  { id: 'T5', ask: 'How much will I get paid for the whole Saskatchewan tour?',
    done: { screens: ['tour', 'home'], see: 'Your pay for the tour:[\\s\\S]{0,120}\\$1,702' } , path: [] },
  { id: 'T6', ask: "Which of the Saskatchewan shows did I tell the band I can't do?",
    done: { screens: ['tour', 'home'], see: "You can't do run 4 \\(Estevan, Weyburn\\)|Run 4[\\s\\S]{0,80}You can't[\\s\\S]{0,40}Estevan" } , path: [['scroll', 'down']] },
];
