document.addEventListener('DOMContentLoaded', () => {
    const savedPeriodo = sessionStorage.getItem('boletaPeriodo');
    const rawText = sessionStorage.getItem('boletaRawText');

    if (!savedPeriodo || !rawText) {
        window.location.href = 'index.html';
        return;
    }

    const periodoConfig = JSON.parse(savedPeriodo);
    const freeDaysList = Array.isArray(periodoConfig.freeDays) ? periodoConfig.freeDays : [0, 6];
    const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];

    function formatCRC(amount) {
        return '₡' + amount.toLocaleString('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function formatReadableDate(isoStr) {
        const [y, m, d] = isoStr.split('-');
        return `${d}/${m}/${y}`;
    }

    // Actualizar encabezados
    document.getElementById('cal-title').textContent = `Calendario de Auditoría • Boleta ${periodoConfig.boletaMonth}`;
    document.getElementById('cal-subtitle').textContent = `Período de corte analizado: ${formatReadableDate(periodoConfig.startDate)} al ${formatReadableDate(periodoConfig.endDate)}`;

    // Catálogo oficial de códigos y nombres
    const CATALOGO_HORAS = {
        '0101': { nombre: 'Sencilla Diurna', pdfLabel: 'Extras Sencillas Diurnas', tipo: 'double' },
        '0102': { nombre: 'Sencilla Nocturna', pdfLabel: 'Extras Sencillas Noct.', tipo: 'extra' },
        '0103': { nombre: 'Vez y med. Diurna', pdfLabel: 'Extras Vez Y Media Diurn.', tipo: 'extra' },
        '0104': { nombre: 'Vez y med. Noct.', pdfLabel: 'Extras Vez Y Media Noct.', tipo: 'extra' },
        '0108': { nombre: 'Fija Nocturna', pdfLabel: 'Extras Fijas Nocturnas', tipo: 'turno' },
        '0131': { nombre: 'Vez y med. Mixta', pdfLabel: 'Extras Vez y Media Mixtas', tipo: 'extra' },
        '0132': { nombre: 'Doble Diurna', pdfLabel: 'Extras 1.5 Dobles Diurnas', tipo: 'double' },
        '0134': { nombre: 'Doble Nocturna', pdfLabel: 'Extras 1.5 Dobles Nocturn', tipo: 'double' },
        '0135': { nombre: 'Fija Mixta', pdfLabel: 'Extras Fijas Mixtas', tipo: 'turno' }
    };

 // --- 1. PARSER DEL TEXTO DEL PDF DE RECOPE ---
    function parseBoletaText(text) {
        const parseCRNum = (str) => str ? parseFloat(str.replace(/\./g, '').replace(',', '.')) : 0;

        // Extraer datos del empleado
        const empMatch = text.match(/Nombre y Apellido:\s*([A-Za-zÁÉÍÓÚÑáéíóúñ\s]+?)(?=Cédula:|Centro|Salario|$)/i);
        if (empMatch && empMatch[1].trim()) {
            document.getElementById('employee-badge').textContent = `👤 ${empMatch[1].trim()}`;
        }

        // Extraer Totales (Total Ingreso y Neto a pagar)
        const brutoMatch = text.match(/Total Ingreso\s+([\d.,]+)/i);
        const netoMatch = text.match(/Neto a pagar\s+([\d.,]+)/i);
        const brutoTotal = brutoMatch ? parseCRNum(brutoMatch[1]) : 0;
        const netoTotal = netoMatch ? parseCRNum(netoMatch[1]) : 0;

        // Extraer de la parte superior (Ingresos) el monto y cantidad para calcular la tarifa real por hora
        // Aislamos la página 1 para no confundir con el detalle de la página 2
        const page1Text = text.split('--- PAGINA 2 ---')[0] || text;
        const tarifasReales = {};

        Object.keys(CATALOGO_HORAS).forEach(code => {
            const info = CATALOGO_HORAS[code];
            // Escapar puntos en el texto de búsqueda de la boleta
            const escapedLabel = info.pdfLabel.replace(/\./g, '\\.?');
            // Busca: "Extras Vez Y Media Noct. 51,00 214.649,31"
            const regexTop = new RegExp(`${escapedLabel}\\s+(\\d+[.,]\\d{2})\\s+([\\d.,]+)`, 'i');
            const matchTop = page1Text.match(regexTop);

            if (matchTop) {
                const cantidad = parseCRNum(matchTop[1]);
                const importe = parseCRNum(matchTop[2]);
                const valorHora = cantidad > 0 ? (importe / cantidad) : 0;
                tarifasReales[code] = {
                    cantidad,
                    importe,
                    valorHora
                };
            } else {
                tarifasReales[code] = null;
            }
        });

        // Pintar la barra superior de Referencias con Código + Nombre + Valor Hora calculado
        const legendItemsEl = document.getElementById('legend-items');
        legendItemsEl.innerHTML = '';

        Object.keys(CATALOGO_HORAS).forEach(code => {
            const info = CATALOGO_HORAS[code];
            const dataTarifa = tarifasReales[code];
            const chip = document.createElement('span');

            if (dataTarifa && dataTarifa.cantidad > 0) {
                chip.className = `rate-chip code-${code}`;
                chip.innerHTML = `<strong>${code}</strong> - ${info.nombre}: <u>${formatCRC(dataTarifa.valorHora)}/h</u>`;
                chip.title = `${dataTarifa.cantidad} hrs pagadas = ${formatCRC(dataTarifa.importe)}`;
            } else {
                chip.className = 'rate-chip is-empty';
                chip.innerHTML = `<strong>${code}</strong> - ${info.nombre}: -`;
            }
            legendItemsEl.appendChild(chip);
        });

        // Extraer registros diarios de horas extras de la página 2
        const regexDetalle = /\b(\d{4})\b\s+([A-Za-z0-9ÁÉÍÓÚÑáéíóúñ.\s]+?)\s+(\d{2})\.(\d{2})\.(\d{4})\s+(\d+[.,]\d{2})\s+Horas/g;

        const dailyMap = {};
        let totalExtrasHrs = 0;
        let totalTurnosHrs = 0;

        let match;
        while ((match = regexDetalle.exec(text)) !== null) {
            const code = match[1];
            const desc = match[2].trim();
            const day = match[3];
            const month = match[4];
            const year = match[5];
            const hours = parseFloat(match[6].replace(',', '.'));
            const isoDate = `${year}-${month}-${day}`;

            if (!dailyMap[isoDate]) {
                dailyMap[isoDate] = {
                    items: [],
                    turnoHours: 0,
                    extraHours: 0,
                    baseHours: 8,
                    inferredShift: 'L'
                };
            }

            const infoCatalogo = CATALOGO_HORAS[code] || { nombre: desc, tipo: 'extra' };

            dailyMap[isoDate].items.push({
                code,
                nombreCorto: infoCatalogo.nombre,
                desc,
                hours,
                tipo: infoCatalogo.tipo
            });

            // 0108 (Fija Nocturna) y 0135 (Fija Mixta) corresponden a extras fijas de turno
            if (code === '0108' || code === '0135') {
                dailyMap[isoDate].turnoHours += hours;
                totalTurnosHrs += hours;
            } else {
                if (code === '0101' && hours === 8) {
                    dailyMap[isoDate].baseHours = 0;
                }
                dailyMap[isoDate].extraHours += hours;
                totalExtrasHrs += hours;
            }
        }

        // --- DEDUCCIÓN DE TURNOS POR SEMANA OPERATIVA Y CICLO ROTATIVO (3 -> 2 -> 1 -> 3) ---
        // Determinar el día de inicio de semana operativa según los días libres del usuario
        // (El día siguiente al último día libre consecutivo; ej. si libres son Vie[5] y Sáb[6], la semana inicia Dom[0])
        function getWorkWeekStartDay(freeDays) {
            if (!freeDays || freeDays.length === 0) return 1; // Lunes por defecto
            for (let d = 0; d < 7; d++) {
                const prevDay = (d + 6) % 7;
                if (!freeDays.includes(d) && freeDays.includes(prevDay)) {
                    return d;
                }
            }
            return 1;
        }

        const weekStartDay = getWorkWeekStartDay(freeDaysList);

        function getWorkWeekKey(dateObj) {
            const d = new Date(dateObj);
            const diff = (d.getDay() - weekStartDay + 7) % 7;
            d.setDate(d.getDate() - diff);
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        }

        // 1. Analizar señales de cada semana operativa presente en el rango
        const startObj = new Date(periodoConfig.startDate + 'T00:00:00');
        const endObj = new Date(periodoConfig.endDate + 'T00:00:00');
        const weekKeys = [];
        const weekInfo = {};

        let cursor = new Date(startObj);
        while (cursor <= endObj) {
            const wKey = getWorkWeekKey(cursor);
            if (!weekInfo[wKey]) {
                weekKeys.push(wKey);
                weekInfo[wKey] = {
                    count0103: 0,
                    count0104: 0,
                    count0108: 0,
                    countMixta: 0, // 0131 o 0135
                    workDaysCount: 0,
                    resolvedShift: null // '1', '2' o '3'
                };
            }

            const isFree = freeDaysList.includes(cursor.getDay());
            const iso = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
            const rec = dailyMap[iso];

            if (!isFree || rec) {
                weekInfo[wKey].workDaysCount++;
            }

            if (rec) {
                if (rec.items.some(i => i.code === '0103')) weekInfo[wKey].count0103++;
                if (rec.items.some(i => i.code === '0104')) weekInfo[wKey].count0104++;
                if (rec.items.some(i => i.code === '0131' || i.code === '0135')) weekInfo[wKey].countMixta++;
                if (rec.items.some(i => i.code === '0108')) weekInfo[wKey].count0108++;
            }
            cursor.setDate(cursor.getDate() + 1);
        }

        // 2. Asignar turnos inequívocos por evidencia directa de la semana operativa
        weekKeys.forEach(wKey => {
            const w = weekInfo[wKey];
            if (w.countMixta > 0) {
                w.resolvedShift = '2'; // Turno 2 (Mixto)
            } else if (w.count0103 > 0 && w.count0108 === 0) {
                w.resolvedShift = '1'; // Turno 1 (Diurno)
            } else if (w.count0104 > 0 && w.count0108 > 0) {
                w.resolvedShift = '3'; // Turno 3 (Nocturno)
            } else if (w.count0108 === 0 && w.workDaysCount > 0) {
                // Semana laborable completa sin extras fijas 0108/0135 -> Turno 1 ordinario
                w.resolvedShift = '1';
            }
        });

        // 3. Regla de dos semanas consecutivas con código 0108 sin resolver -> Primera es Turno 3, segunda es Turno 2
        for (let i = 0; i < weekKeys.length - 1; i++) {
            const wCurr = weekInfo[weekKeys[i]];
            const wNext = weekInfo[weekKeys[i + 1]];

            if (wCurr.count0108 > 0 && wNext.count0108 > 0 && !wCurr.resolvedShift && !wNext.resolvedShift) {
                wCurr.resolvedShift = '3';
                wNext.resolvedShift = '2';
            }
        }

        // 4. Propagar el ciclo (3 -> 2 -> 1 -> 3) solo a semanas que aún estén sin resolver
        const nextShiftMap = { '3': '2', '2': '1', '1': '3' };
        const prevShiftMap = { '2': '3', '1': '2', '3': '1' };

        // Hacia adelante
        for (let i = 0; i < weekKeys.length - 1; i++) {
            const currShift = weekInfo[weekKeys[i]].resolvedShift;
            if (currShift && !weekInfo[weekKeys[i + 1]].resolvedShift) {
                weekInfo[weekKeys[i + 1]].resolvedShift = nextShiftMap[currShift];
            }
        }
        // Hacia atrás
        for (let i = weekKeys.length - 1; i > 0; i--) {
            const currShift = weekInfo[weekKeys[i]].resolvedShift;
            if (currShift && !weekInfo[weekKeys[i - 1]].resolvedShift) {
                weekInfo[weekKeys[i - 1]].resolvedShift = prevShiftMap[currShift];
            }
        }

        // 5. Asignar el turno resuelto a cada registro diario (respetando coberturas especiales)
        Object.keys(dailyMap).forEach(dateKey => {
            const d = dailyMap[dateKey];
            const dateObj = new Date(dateKey + 'T00:00:00');
            const wKey = getWorkWeekKey(dateObj);
            const weekShift = weekInfo[wKey] ? weekInfo[wKey].resolvedShift : null;

            const has0101Full = d.items.some(i => i.code === '0101' && i.hours === 8);

            if (has0101Full && d.items.length === 1) {
                d.inferredShift = 'Esp.';
            } else if (weekShift) {
                d.inferredShift = weekShift;
            } else if (d.items.some(i => i.code === '0108')) {
                d.inferredShift = '2 / 3';
            } else if (d.items.some(i => i.code === '0103')) {
                d.inferredShift = '1';
            } else {
                d.inferredShift = 'Esp.';
            }
        });

        // Guardar referencia global de semanas resueltas para los días sin extras
        window.__resolvedWeekShifts = { weekInfo, getMondayKey: getWorkWeekKey };

        // Calcular dinero real usando las tarifas extraídas de la página 1
        let moneyTurnos = 0;
        ['0108', '0135'].forEach(c => {
            if (tarifasReales[c]) moneyTurnos += tarifasReales[c].importe;
        });

        let moneyExtras = 0;
        Object.keys(tarifasReales).forEach(c => {
            if (c !== '0108' && c !== '0135' && tarifasReales[c]) {
                moneyExtras += tarifasReales[c].importe;
            }
        });

        // Actualizar tarjetas superiores
        document.getElementById('stat-extras-hrs').textContent = `${totalExtrasHrs} hrs`;
        document.getElementById('stat-extras-money').textContent = moneyExtras > 0 ? formatCRC(moneyExtras) : 'Bitácora + Feriados';
        document.getElementById('stat-turnos-hrs').textContent = `${totalTurnosHrs} hrs`;
        document.getElementById('stat-turnos-money').textContent = formatCRC(moneyTurnos);
        document.getElementById('stat-total-hrs').textContent = `${totalExtrasHrs + totalTurnosHrs} hrs`;

        // Privacidad en Neto a Pagar
        const statNetoEl = document.getElementById('stat-neto');
        const statBrutoEl = document.getElementById('stat-bruto');
        const btnToggleNeto = document.getElementById('btn-toggle-neto');

        const textoNetoReal = netoTotal > 0 ? formatCRC(netoTotal) : 'Ver PDF';
        const textoBrutoReal = brutoTotal > 0 ? `Bruto: ${formatCRC(brutoTotal)}` : 'Detalle extraído';
        let montosVisibles = false;

        statNetoEl.textContent = '₡••••••';
        statBrutoEl.textContent = 'Bruto: ₡••••••';

        btnToggleNeto.addEventListener('click', () => {
            if (!montosVisibles) {
                const confirmado = confirm('🔒 Información confidencial\n\n¿Confirmas que deseas mostrar el Salario Neto y Bruto en pantalla?');
                if (!confirmado) return;

                statNetoEl.textContent = textoNetoReal;
                statBrutoEl.textContent = textoBrutoReal;
                btnToggleNeto.textContent = '🙈 Ocultar';
                montosVisibles = true;
            } else {
                statNetoEl.textContent = '₡••••••';
                statBrutoEl.textContent = 'Bruto: ₡••••••';
                btnToggleNeto.textContent = '👁️ Mostrar';
                montosVisibles = false;
            }
        });

        return dailyMap;
    }

    const dailyRecords = parseBoletaText(rawText);

    // --- 2. RENDERIZADO DEL CALENDARIO POR RANGO DE FECHAS ---
    const calendarGrid = document.getElementById('calendar-grid');
    const startDate = new Date(periodoConfig.startDate + 'T00:00:00');
    const endDate = new Date(periodoConfig.endDate + 'T00:00:00');

    // Rellenar espacios vacíos antes del primer día de la semana (Lunes = 0 ... Domingo = 6)
    const firstDayOfWeek = (startDate.getDay() + 6) % 7;
    for (let i = 0; i < firstDayOfWeek; i++) {
        const pad = document.createElement('div');
        pad.className = 'day-cell empty-pad';
        calendarGrid.appendChild(pad);
    }
    
    // Iterar día por día desde startDate hasta endDate
    let current = new Date(startDate);
    while (current <= endDate) {
        const y = current.getFullYear();
        const m = String(current.getMonth() + 1).padStart(2, '0');
        const d = String(current.getDate()).padStart(2, '0');
        const isoKey = `${y}-${m}-${d}`;
        const monthShort = monthNames[current.getMonth()];

        const record = dailyRecords[isoKey];
        const cell = document.createElement('div');
        cell.className = record ? 'day-cell' : 'day-cell free-day';

        if (record) {
            // Total horas del día: 8h ordinarias + horas extra bitácora (igual que en tu plantilla: ej. 8 + 11 = 19)
            const totalDayWorked = record.baseHours + record.extraHours;

            const pillsHTML = record.items.map(item => {
                const pillColor = CATALOGO_HORAS[item.code] ? `code-${item.code}` : 'code-default';
                return `
                    <div class="code-pill ${pillColor}" title="${item.code} - ${item.nombreCorto} (${item.desc})">
                        <span><strong>${item.code}</strong> - ${item.nombreCorto}</span>
                        <strong>+${item.hours}h</strong>
                    </div>
                `;
            }).join('');

            cell.innerHTML = `
                <div>
                    <div class="day-header">
                        <span class="day-number">${current.getDate()}</span>
                        <span class="day-month-tag">${monthShort}</span>
                    </div>
                    <div class="day-metrics">
                        <div class="metric-box">
                            <span class="metric-label">Turno</span>
                            <span class="metric-val">${record.inferredShift}</span>
                        </div>
                        <div class="metric-box">
                            <span class="metric-label">Horas</span>
                            <span class="metric-val">${totalDayWorked}</span>
                        </div>
                    </div>
                    <div class="day-breakdown">
                        ${pillsHTML}
                    </div>
                </div>
                <div class="audit-footer">
                    <select class="status-select status-neutral" data-date="${isoKey}">
                        <option value="neutral" selected>⏳ Validar</option>
                        <option value="ok">✔ Bien</option>
                        <option value="bad">✖ Mal</option>
                    </select>
                    <textarea class="audit-note hidden" rows="2" placeholder="Ej: Me reportaron 2 y eran 4. Faltaron 2."></textarea>
                </div>
            `;
       } else {
            const isFreeDay = freeDaysList.includes(current.getDay());

            if (isFreeDay) {
                cell.className = 'day-cell free-day';
                cell.innerHTML = `
                    <div>
                        <div class="day-header">
                            <span class="day-number" style="color:#64748b;">${current.getDate()}</span>
                            <span class="day-month-tag">${monthShort}</span>
                        </div>
                        <div class="day-metrics">
                            <div class="metric-box">
                                <span class="metric-label" style="color:#64748b;">Turno</span>
                                <span class="metric-val" style="color:#16a34a;">Libre</span>
                            </div>
                            <div class="metric-box">
                                <span class="metric-label" style="color:#64748b;">Horas</span>
                                <span class="metric-val" style="color:#64748b;">-</span>
                            </div>
                        </div>
                    </div>
                    <div class="audit-footer">
                        <select class="status-select status-neutral" data-date="${isoKey}">
                            <option value="neutral" selected>⏳ Validar</option>
                            <option value="ok">✔ Bien</option>
                            <option value="bad">✖ Mal</option>
                        </select>
                        <textarea class="audit-note hidden" rows="2" placeholder="Ej: Trabajé mi día libre y no lo reportaron."></textarea>
                    </div>
                `;
        } else {
                // Día laborable sin horas extras en boleta -> Usa el turno resuelto de la semana (por defecto 1)
                const { weekInfo, getMondayKey } = window.__resolvedWeekShifts || {};
                const wKey = getMondayKey ? getMondayKey(current) : null;
                const shiftForDay = (wKey && weekInfo[wKey] && weekInfo[wKey].resolvedShift)
                    ? weekInfo[wKey].resolvedShift
                    : '1';

                cell.className = 'day-cell';
                cell.innerHTML = `
                    <div>
                        <div class="day-header">
                            <span class="day-number">${current.getDate()}</span>
                            <span class="day-month-tag">${monthShort}</span>
                        </div>
                        <div class="day-metrics">
                            <div class="metric-box">
                                <span class="metric-label">Turno</span>
                                <span class="metric-val">${shiftForDay}</span>
                            </div>
                            <div class="metric-box">
                                <span class="metric-label">Horas</span>
                                <span class="metric-val">8</span>
                            </div>
                        </div>
                        <div class="day-breakdown">
                            <div class="code-pill code-default" title="Jornada ordinaria sin extras reportadas">
                                <span>Jornada ordinaria</span>
                                <strong>8h</strong>
                            </div>
                        </div>
                    </div>
                    <div class="audit-footer">
                        <select class="status-select status-neutral" data-date="${isoKey}">
                            <option value="neutral" selected>⏳ Validar</option>
                            <option value="ok">✔ Bien</option>
                            <option value="bad">✖ Mal</option>
                        </select>
                        <textarea class="audit-note hidden" rows="2" placeholder="Ej: Hice 2 extras este día y no salieron."></textarea>
                    </div>
                `;
            }
        }
        
        calendarGrid.appendChild(cell);
        current.setDate(current.getDate() + 1);
    }

    // --- 3. INTERACTIVIDAD DE AUDITORÍA (BIEN / MAL + NOTAS) ---
    calendarGrid.addEventListener('change', (e) => {
        if (e.target.classList.contains('status-select')) {
            const select = e.target;
            const noteArea = select.nextElementSibling;

            select.classList.remove('status-ok', 'status-bad', 'status-neutral');

            if (select.value === 'bad') {
                select.classList.add('status-bad');
                noteArea.classList.remove('hidden');
                noteArea.focus();
            } else if (select.value === 'ok') {
                select.classList.add('status-ok');
                noteArea.classList.add('hidden');
            } else {
                select.classList.add('status-neutral');
                noteArea.classList.add('hidden');
            }
        }
    });
});