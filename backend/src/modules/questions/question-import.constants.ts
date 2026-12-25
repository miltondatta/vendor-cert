export const QUESTION_IMPORT_QUEUE = 'question-import';

export enum QuestionImportJobName {
  Process = 'process',
}

export interface QuestionImportProcessJobData {
  jobId: string;
}

export const QUESTION_IMPORT_MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MiB
export const QUESTION_IMPORT_MAX_ROWS = 2000;

/**
 * Milestone 07 §13 — documented CSV column format. `options`/`subQuestions`
 * are JSON (each item needs per-field structure: label/isCorrect/order/
 * matchKey); `acceptedAnswers`/`tags`/`mediaRefs` are simple pipe (`|`)
 * separated lists — friendlier to author by hand than JSON for a flat list.
 *
 * type,title,text,scenariocontent,options,correctanswer,acceptedanswers,rubric,subquestions,explanation,referencesource,marks,difficulty,tags,mediarefs,estimatedtimeseconds,language,domaintag
 *
 * Example row (single_choice):
 * single_choice,Capital of France,"What is the capital of France?",,"[{""label"":""Paris"",""isCorrect"":true},{""label"":""Lyon"",""isCorrect"":false}]",,,,,,,,easy,geography|europe,,30,en,Geography
 */
export const QUESTION_IMPORT_CSV_COLUMNS = [
  'type',
  'title',
  'text',
  'scenariocontent',
  'options',
  'correctanswer',
  'acceptedanswers',
  'rubric',
  'subquestions',
  'explanation',
  'referencesource',
  'marks',
  'difficulty',
  'tags',
  'mediarefs',
  'estimatedtimeseconds',
  'language',
  'domaintag',
] as const;
