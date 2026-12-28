import { useState, useEffect, useCallback, useRef } from 'react';

export function useLocalStorage<T>(
  key: string,
  initialValue: T,
  validate?: (value: unknown) => value is T
): [T, (value: T | ((prev: T) => T)) => void] {
  const initialRef = useRef(initialValue);
  const validateRef = useRef(validate);
  initialRef.current = initialValue;
  validateRef.current = validate;

  const readValue = useCallback((): T => {
    try {
      const item = window.localStorage.getItem(key);
      if (!item) return initialRef.current;
      const parsed: unknown = JSON.parse(item);
      if (validateRef.current && !validateRef.current(parsed)) {
        return initialRef.current;
      }
      return parsed as T;
    } catch {
      return initialRef.current;
    }
  }, [key]);

  const [storedValue, setStoredValue] = useState<T>(readValue);

  const setValue = useCallback(
    (value: T | ((prev: T) => T)) => {
      setStoredValue((prev) => {
        const nextValue = value instanceof Function ? value(prev) : value;
        try {
          window.localStorage.setItem(key, JSON.stringify(nextValue));
        } catch {
          // Ignore storage quota or serialization errors in restricted contexts
        }
        return nextValue;
      });
    },
    [key]
  );

  useEffect(() => {
    setStoredValue(readValue());
  }, [readValue]);

  return [storedValue, setValue];
}
