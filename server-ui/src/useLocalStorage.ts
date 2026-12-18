import { useCallback, useEffect, useState } from 'react';

export type SavedInfo = { ready: boolean; message: string; readError?: boolean };

/** Keeps a JSON value in this browser's localStorage. Nothing is sent anywhere. */
export function useLocalStorage<T>(key: string, initial: T, read: (storage: Storage, initial: T) => T): [T, (v: T) => void, SavedInfo] {
    const [value, setValue] = useState<T>(initial);
    const [info, setInfo] = useState<SavedInfo>({ ready: false, message: '' });
    useEffect(() => {
        try {
            setValue(read(window.localStorage, initial));
            setInfo({ ready: true, message: '' });
        } catch {
            setInfo({ ready: true, readError: true, message: 'לא ניתן לקרוא את השמירה בדפדפן. הקלט המקורי לא שונה. עריכות בדף הזה לא יישמרו.' });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);
    const set = useCallback((v: T) => {
        setValue(v);
        if (info.readError) return;
        try { window.localStorage.setItem(key, JSON.stringify(v)); } catch { setInfo({ ready: true, message: 'לא ניתן לשמור שינויים בדפדפן הזה.' }); }
    }, [key, info.readError]);
    return [value, set, info];
}
