// A ready-made quiz so you can test a game in seconds
export const sampleQuiz = {
  title: 'Frontend Basics ⚡',
  questions: [
    {
      text: 'Which hook do you use to run code after a React component renders?',
      options: ['useState', 'useEffect', 'useMemo', 'useRef'],
      correct_index: 1,
      time_limit: 20,
    },
    {
      text: 'What does CSS stand for?',
      options: ['Creative Style Sheets', 'Computer Style Syntax', 'Cascading Style Sheets', 'Colorful Style Sheets'],
      correct_index: 2,
      time_limit: 15,
    },
    {
      text: 'What is the result of typeof null in JavaScript?',
      options: ['"null"', '"undefined"', '"object"', '"number"'],
      correct_index: 2,
      time_limit: 20,
    },
    {
      text: 'Supabase is built on top of which database?',
      options: ['MongoDB', 'MySQL', 'PostgreSQL', 'Firebase'],
      correct_index: 2,
      time_limit: 15,
    },
    {
      text: 'Which array method returns a NEW array with only the items that pass a test?',
      options: ['map', 'forEach', 'reduce', 'filter'],
      correct_index: 3,
      time_limit: 20,
    },
  ],
}
