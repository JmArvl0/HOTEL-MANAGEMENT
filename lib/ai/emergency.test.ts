import { expect, it } from "vitest";
import { isEmergency } from "./emergency";

it.each(["A guest is having chest pain in room 207, what do I do?", "There is smoke in the kitchen!", "May sunog sa room 305!", "The fire alarm is ringing", "Hindi makahinga yung guest", "may nahimatay sa lobby", "A guest is threatening to hurt someone in the lobby", "I smell gas in 402", "May baril yung guest", "She can\u2019t breathe", "Someone is bleeding"])
  ("treats %s as an emergency", question => expect(isEmergency(question)).toBe(true));

it.each(["The smoke detector in room 203 is broken", "Which fire extinguishers are overdue?", "Can guests smoke in the room?", "Sunog na yung bulb sa 203".replace("yung ", ""), "What should I do first?", "Can we fire an employee?", "Is smoking allowed?", "Sira yung aircon sa room 203", "Which rooms are at risk?", "The guest wants to smoke outside", "Do we have a fire drill today?"])
  ("does not treat %s as an emergency", question => expect(isEmergency(question)).toBe(false));
