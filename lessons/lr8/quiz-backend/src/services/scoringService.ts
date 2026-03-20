export interface EssayGrade {
  criterion: string; // название критерия (например: "структура", "аргументы")
  points: number;    // сколько баллов поставил проверяющий
}

// ==========================
// Интерфейс критерия (рубрики)
// ==========================
export interface RubricItem {
  criterion: string; // название критерия
  maxPoints: number; // максимум баллов за этот критерий
}

// ==========================
// Сервис подсчёта баллов
// ==========================
export class ScoringService {

  // ==========================
  // Оценка multiple-select (несколько вариантов ответа)
  // ==========================
  scoreMultipleSelect(correctAnswers: string[], studentAnswers: string[]): number {
    let score = 0;

    for (const answer of studentAnswers) {
      if (correctAnswers.includes(answer)) {
        // правильный ответ → +1
        score += 1;
      } else {
        // неправильный → штраф
        score -= 0.5;
      }
    }

    // итог не может быть меньше 0
    return Math.max(0, score);
  }

  // ==========================
  // Оценка эссе по рубрике
  // ==========================
  scoreEssay(grades: EssayGrade[], rubric: RubricItem[]): number {
    let total = 0;

    for (const grade of grades) {
      // ищем критерий в рубрике
      const rubricItem = rubric.find((r) => r.criterion === grade.criterion);

      // если критерия нет — пропускаем
      if (!rubricItem) continue;

      // ограничиваем балл максимумом
      const capped = Math.min(grade.points, rubricItem.maxPoints);

      // и не даём уйти в минус
      total += Math.max(0, capped);
    }

    return total;
  }

  // ==========================
  // Максимальный балл за эссе
  // ==========================
  maxEssayScore(rubric: RubricItem[]): number {
    // суммируем maxPoints всех критериев
    return rubric.reduce((sum, item) => sum + item.maxPoints, 0);
  }
}

// Экземпляр сервиса (singleton)
export const scoringService = new ScoringService();