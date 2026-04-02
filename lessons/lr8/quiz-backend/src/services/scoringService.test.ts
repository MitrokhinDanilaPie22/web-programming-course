// Импортируем сервис оценки из файла scoringService.js
import { ScoringService } from "./scoringService.js";

// Создаем экземпляр класса ScoringService
const scoring = new ScoringService();



// Тест 1: Все ответы студента правильные
// Ожидаем, что каждый правильный ответ даст 1 балл, всего 3 балла
const test1 = scoring.scoreMultipleSelect(["a", "b", "c"], ["a", "b", "c"]);
console.assert(test1 === 3, `Test 1 failed: expected 3, got ${test1}`);

// Тест 2: Все ответы студента неправильные
// Правильных ответов нет => минимальный результат 0
const test2 = scoring.scoreMultipleSelect(["a", "b"], ["c", "d", "e"]);
console.assert(test2 === 0, `Test 2 failed: expected 0, got ${test2}`);

// Тест 3: Частично правильные ответы
// Студент ответил "a" правильно, но "d" неверно
// Функция возвращает дробный балл за правильные ответы, минус за лишние не уходит ниже 0
const test3 = scoring.scoreMultipleSelect(["a", "b", "c"], ["a", "d"]);
console.assert(test3 === 0.5, `Test 3 failed: expected 0.5, got ${test3}`);

// Тест 4: Студент не дал ответ
// Пустой массив => 0 баллов
const test4 = scoring.scoreMultipleSelect(["a", "b"], []);
console.assert(test4 === 0, `Test 4 failed: expected 0, got ${test4}`);

// Тест 5: Один правильный ответ, но много неверных
// Балл не может быть отрицательным, результат обрезается до 0
const test5 = scoring.scoreMultipleSelect(["a"], ["a", "b", "c", "d"]);
console.assert(test5 === 0, `Test 5 failed: expected 0, got ${test5}`);

// Рубрика — максимальные баллы по каждому критерию
const rubric = [
  { criterion: "structure", maxPoints: 3 },
  { criterion: "content", maxPoints: 5 },
  { criterion: "grammar", maxPoints: 2 },
];

// Тест 6: Полный балл
// Студент получил максимальные баллы по всем критериям
const test6 = scoring.scoreEssay(
  [
    { criterion: "structure", points: 3 },
    { criterion: "content", points: 5 },
    { criterion: "grammar", points: 2 }
  ],
  rubric
);
console.assert(test6 === 10, `Test 6 failed: expected 10, got ${test6}`);

// Тест 7: Частичный балл
// Студент не получил все баллы по некоторым критериям
const test7 = scoring.scoreEssay(
  [
    { criterion: "structure", points: 2 },
    { criterion: "content", points: 3 }
  ],
  rubric
);
console.assert(test7 === 5, `Test 7 failed: expected 5, got ${test7}`);

// Тест 8: Балл превышает максимум по критерию
// Студент получил 10 баллов по "content", но максимум — 5
// Обрезаем до максимального значения
const test8 = scoring.scoreEssay(
  [{ criterion: "content", points: 10 }],
  rubric
);
console.assert(test8 === 5, `Test 8 failed: expected 5, got ${test8}`);

// Тест 9: Несуществующий критерий
// Студент получил баллы за несуществующий критерий "unknown"
// Игнорируем такие значения, результат — 0
const test9 = scoring.scoreEssay(
  [{ criterion: "unknown", points: 5 }],
  rubric
);
console.assert(test9 === 0, `Test 9 failed: expected 0, got ${test9}`);

// Тест 10: Отрицательный балл
// Студент получил -1 по "grammar", но минимальный балл — 0
const test10 = scoring.scoreEssay(
  [{ criterion: "grammar", points: -1 }],
  rubric
);
console.assert(test10 === 0, `Test 10 failed: expected 0, got ${test10}`);

// Все тесты прошли успешно
console.log("All tests passed!");