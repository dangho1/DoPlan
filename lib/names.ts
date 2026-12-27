type NamedPerson = {
  first_name?: string | null;
  last_name?: string | null;
  display_name?: string | null;
  email?: string | null;
};

const clean = (value: string | null | undefined) => value?.trim() ?? "";

/** What somebody is called in the app: the first name, when they have given one. */
export const shownName = (person: NamedPerson) =>
  clean(person.first_name) || fullName(person);

/** The name that tells two people with the same first name apart. */
export const fullName = (person: NamedPerson) =>
  clean(person.display_name) ||
  [person.first_name, person.last_name].map(clean).filter(Boolean).join(" ") ||
  clean(person.email);

/** Everybody's name by their id, for people who are shown together. */
export function shownNames(
  people: readonly (NamedPerson & { user_id: string })[],
): Map<string, string> {
  const firstNames = people.map((person) => shownName(person).toLocaleLowerCase());
  return new Map(
    people.map((person, index) => {
      const isShared = firstNames.some(
        (name, other) =>
          name === firstNames[index] && people[other].user_id !== person.user_id,
      );
      return [person.user_id, isShared ? fullName(person) : shownName(person)];
    }),
  );
}

/** The same name, whatever the capitals and spaces around it. Nothing is no name. */
export const sameName = (typed: string, name: string) =>
  typed.trim() !== "" &&
  typed.trim().toLocaleLowerCase() === name.trim().toLocaleLowerCase();
