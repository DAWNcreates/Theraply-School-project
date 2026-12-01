package com.theraply.ai.infra;

/** pgvector's text form for a vector: {@code [0.1,0.2,...]}. */
public final class VectorLiterals {

  private VectorLiterals() {}

  public static String of(float[] vector) {
    StringBuilder builder = new StringBuilder(vector.length * 8 + 2);
    builder.append('[');
    for (int i = 0; i < vector.length; i++) {
      if (i > 0) {
        builder.append(',');
      }
      builder.append(vector[i]);
    }
    return builder.append(']').toString();
  }
}
