package com.theraply.shared.privacy;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.asm.ClassReader;
import org.springframework.asm.ClassVisitor;
import org.springframework.asm.Handle;
import org.springframework.asm.MethodVisitor;
import org.springframework.asm.SpringAsmInfo;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.type.filter.AnnotationTypeFilter;

/**
 * N7: types marked {@link Sensitive} must declare their own {@code toString()} so that content can
 * never leak into logs or error messages through the default record/Object implementation.
 */
class SensitiveToStringGuardTest {

  /**
   * Returns true when the class has a hand-written toString(). A record always has a declared
   * toString(), but when it is compiler-generated its body is an invokedynamic call to {@code
   * java.lang.runtime.ObjectMethods}, which prints every component; that is what we must detect.
   */
  static boolean declaresToString(Class<?> type) throws IOException {
    try {
      type.getDeclaredMethod("toString");
    } catch (NoSuchMethodException e) {
      return false;
    }
    if (!type.isRecord()) {
      return true;
    }
    String resource = "/" + type.getName().replace('.', '/') + ".class";
    boolean[] generated = {false};
    try (InputStream in = type.getResourceAsStream(resource)) {
      new ClassReader(in)
          .accept(
              new ClassVisitor(SpringAsmInfo.ASM_VERSION) {
                @Override
                public MethodVisitor visitMethod(
                    int access, String name, String descriptor, String signature, String[] ex) {
                  if (!name.equals("toString") || !descriptor.equals("()Ljava/lang/String;")) {
                    return null;
                  }
                  return new MethodVisitor(SpringAsmInfo.ASM_VERSION) {
                    @Override
                    public void visitInvokeDynamicInsn(
                        String n, String d, Handle bsm, Object... bsmArgs) {
                      if (bsm.getOwner().equals("java/lang/runtime/ObjectMethods")) {
                        generated[0] = true;
                      }
                    }
                  };
                }
              },
              ClassReader.SKIP_DEBUG | ClassReader.SKIP_FRAMES);
    }
    return !generated[0];
  }

  @Test
  void everySensitiveTypeOverridesToString() throws ClassNotFoundException, IOException {
    ClassPathScanningCandidateComponentProvider scanner =
        new ClassPathScanningCandidateComponentProvider(false);
    scanner.addIncludeFilter(new AnnotationTypeFilter(Sensitive.class));

    List<String> offenders = new ArrayList<>();
    for (BeanDefinition definition : scanner.findCandidateComponents("com.theraply")) {
      Class<?> type = Class.forName(definition.getBeanClassName());
      if (!declaresToString(type)) {
        offenders.add(type.getName());
      }
    }

    assertThat(offenders).as("@Sensitive types without their own toString()").isEmpty();
  }

  record LeakyRecord(String content) {}

  record GuardedRecord(String content) {
    @Override
    public String toString() {
      return "GuardedRecord";
    }
  }

  static class LeakyClass {}

  static class GuardedClass {
    @Override
    public String toString() {
      return "GuardedClass";
    }
  }

  @Test
  void theDetectorFlagsTypesThatRelyOnADefaultToString() throws IOException {
    assertThat(declaresToString(LeakyRecord.class)).isFalse();
    assertThat(declaresToString(LeakyClass.class)).isFalse();
    assertThat(declaresToString(GuardedRecord.class)).isTrue();
    assertThat(declaresToString(GuardedClass.class)).isTrue();
  }

  @Test
  void redactedNeverRevealsItsValue() {
    Redacted<String> secret = new Redacted<>("journal text that must not be logged");

    assertThat(secret.toString()).isEqualTo("[REDACTED]").doesNotContain("journal");
    assertThat("value=" + secret).doesNotContain("journal");
  }
}
