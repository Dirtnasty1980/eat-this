import {describe, expect, it} from 'vitest'
import {validateSpecialHours} from '../../nextjs/lib/map/specialHoursValidation'

const holiday = {from: '2027-01-01', through: '2027-01-11', hours: 'closed'}

describe('Sonderöffnungszeiten', () => {
  it('akzeptiert einzelne Tage, geteilte Dienste und Nachtöffnungen in beliebiger Datumsreihenfolge', () => {
    expect(validateSpecialHours([
      {from: '2027-01-12', hours: '12:00–15:00, 18:00–01:00'},
      holiday,
      {from: '2026-12-31', through: null, hours: '18:00-00:00'},
      {from: '2028-02-29', hours: '09:00-12:00,12:00-13:00'},
    ])).toBe(true)
  })

  it('lässt den Wochenplan ohne Ausnahmen bestehen', () => {
    for (const items of [undefined, null, []]) expect(validateSpecialHours(items)).toBe(true)
  })

  it('prüft beide Grenzen einschließlich und erkennt auch eingeschlossene Zeiträume', () => {
    for (const from of ['2027-01-01', '2027-01-05', '2027-01-11']) {
      const duplicate = {from, hours: '12:00–15:00'}
      expect(validateSpecialHours([holiday, duplicate])).toMatch(/überschneidet/)
      expect(validateSpecialHours([duplicate, holiday])).toMatch(/überschneidet/)
    }
  })

  it('verwirft ungültige Daten und Zeitfenster', () => {
    for (const row of [
      null, {}, {hours: 'closed'}, {from: '2027-02-29', hours: 'closed'},
      {...holiday, through: '2026-12-31'}, {...holiday, through: '2027-01-32'},
      {...holiday, from: '2027-1-1'},
    ]) expect(validateSpecialHours([row])).toEqual(expect.any(String))

    for (const hours of [
      '', '00:00–00:00', '18:00–24:00', '09:60–12:00', '09:00-11:61', 'closed,12:00-16:00',
      '12:00-15:00,14:00-18:00', '18:00-02:00, 22:00-23:00', 'offen 18:00–21:00',
    ]) expect(validateSpecialHours([{...holiday, hours}])).toEqual(expect.any(String))
  })
})
