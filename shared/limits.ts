// Keep browser input limits and server validation in sync.
export const limits = {
  name: 100,
  email: 254,
  phoneInput: 16, // The input allows extra characters. Validation still requires 10 digits.
  password: 1024,
  message: 2000,
  note: 1000,
  search: 254,
}
