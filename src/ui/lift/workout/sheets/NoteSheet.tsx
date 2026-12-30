import { useState } from 'react';

import { Button, Column, Field, Sheet } from '@/ui/kit';

/** A note on a lift, shown every time it is done. Saving it empty clears it. */
export function NoteSheet({
  name,
  text,
  onClose,
  onSave,
}: {
  name: string;
  text: string;
  onClose: () => void;
  onSave: (text: string) => void;
}) {
  const [draft, setDraft] = useState(text);
  return (
    <Sheet
      title={`Note for ${name}`}
      detail="Shows on this lift every time you do it."
      onClose={onClose}
      testID="sheet-note"
      footer={<Button title="Save note" onPress={() => onSave(draft)} testID="note-save" />}
    >
      <Column>
        <Field
          label={`Note for ${name}`}
          value={draft}
          onChangeText={setDraft}
          multiline
          autoFocus
          placeholder="Seat 4, feet back"
          testID="note-field"
        />
      </Column>
    </Sheet>
  );
}
