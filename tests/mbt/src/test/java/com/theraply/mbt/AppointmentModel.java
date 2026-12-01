package com.theraply.mbt;

import org.graphwalker.java.annotation.Edge;
import org.graphwalker.java.annotation.Model;
import org.graphwalker.java.annotation.Vertex;

/** The appointment lifecycle model (Appointment.json): one method per vertex and per edge. */
@Model(file = "com/theraply/mbt/Appointment.json")
public interface AppointmentModel {

  @Edge()
  void e_Init();

  @Vertex()
  void v_NoAppointment();

  @Edge()
  void e_BookManual();

  @Edge()
  void e_BookAuto();

  @Vertex()
  void v_Requested();

  @Vertex()
  void v_Confirmed();

  @Edge()
  void e_Confirm();

  @Edge()
  void e_CancelRequested();

  @Edge()
  void e_CancelConfirmed();

  @Edge()
  void e_RescheduleRequested();

  @Edge()
  void e_RescheduleConfirmed();

  @Edge()
  void e_Complete();

  @Edge()
  void e_MarkNoShow();

  @Vertex()
  void v_Cancelled();

  @Vertex()
  void v_Rescheduled();

  @Vertex()
  void v_Completed();

  @Vertex()
  void v_NoShow();

  @Edge()
  void e_Restart();
}
