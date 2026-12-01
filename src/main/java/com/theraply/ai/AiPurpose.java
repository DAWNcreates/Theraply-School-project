package com.theraply.ai;

/**
 * What an AI call is for. Each purpose has its own model, token limit and daily budget in
 * configuration (section 6.0), and usage is accounted per purpose so one feature cannot spend
 * another's allowance.
 */
public enum AiPurpose {
  /** Answering a patient's question from their own writing (section 6.2). */
  RAG,
  /** Analysing a journal entry into controlled-vocabulary emotions and themes (section 6.3). */
  JOURNAL_INSIGHT,
  /** The nuance layer of the safety pipeline (section 6.4). */
  SAFETY_CLASSIFIER
}
