document.addEventListener('DOMContentLoaded', () => {
    const boletaMonthInput = document.getElementById('boleta-month');
    const startDateInput = document.getElementById('start-date');
    const endDateInput = document.getElementById('end-date');
    const rangeSummary = document.getElementById('range-summary');
    const periodForm = document.getElementById('period-form');

    function formatDateISO(year, month, day) {
        return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }

    function updateSummary() {
        if (!startDateInput.value || !endDateInput.value) return;

        const start = new Date(startDateInput.value + 'T00:00:00');
        const end = new Date(endDateInput.value + 'T00:00:00');

        if (end < start) {
            rangeSummary.innerHTML = '⚠️ <strong>Error:</strong> La fecha final no puede ser anterior a la inicial.';
            rangeSummary.style.color = '#dc2626';
            return;
        }

        const diffTime = Math.abs(end - start);
        const totalDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

        rangeSummary.style.color = '#475569';
        rangeSummary.innerHTML = `El calendario abarcará exactamente <strong>${totalDays} días</strong> de auditoría.`;
    }

    function calculateDefaultRange(monthValue) {
        if (!monthValue) return;
        const [yearStr, monthStr] = monthValue.split('-');
        const year = parseInt(yearStr, 10);
        const month = parseInt(monthStr, 10);

        let prevMonth = month - 1;
        let prevYear = year;
        if (prevMonth === 0) {
            prevMonth = 12;
            prevYear = year - 1;
        }

        startDateInput.value = formatDateISO(prevYear, prevMonth, 16);
        endDateInput.value = formatDateISO(year, month, 15);
        updateSummary();
    }

    // Si ya había datos guardados en la sesión, restaurarlos; si no, usar mes actual
    const savedPeriodo = sessionStorage.getItem('boletaPeriodo');
    if (savedPeriodo) {
        const data = JSON.parse(savedPeriodo);
        boletaMonthInput.value = data.boletaMonth;
        startDateInput.value = data.startDate;
        endDateInput.value = data.endDate;

        // Restaurar días libres marcados si existían en la sesión
        if (Array.isArray(data.freeDays)) {
            document.querySelectorAll('#free-days-selector input[type="checkbox"]').forEach(cb => {
                cb.checked = data.freeDays.includes(parseInt(cb.value, 10));
            });
        }

        updateSummary();
    } else {
        const today = new Date();
        const currentMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
        boletaMonthInput.value = currentMonthStr;
        calculateDefaultRange(currentMonthStr);
    }

    boletaMonthInput.addEventListener('change', (e) => calculateDefaultRange(e.target.value));
    startDateInput.addEventListener('change', updateSummary);
    endDateInput.addEventListener('change', updateSummary);

    // Guardar y redirigir a subir.html
    periodForm.addEventListener('submit', (e) => {
        e.preventDefault();

        const start = new Date(startDateInput.value + 'T00:00:00');
        const end = new Date(endDateInput.value + 'T00:00:00');

        if (end < start) {
            alert('Por favor corrige el rango de fechas antes de continuar.');
            return;
        }

        // Capturar los días libres seleccionados (ej. [5, 6] para Viernes y Sábado)
        const selectedFreeDays = Array.from(
            document.querySelectorAll('#free-days-selector input[type="checkbox"]:checked')
        ).map(cb => parseInt(cb.value, 10));

        const periodoConfig = {
            boletaMonth: boletaMonthInput.value,
            startDate: startDateInput.value,
            endDate: endDateInput.value,
            freeDays: selectedFreeDays
        };

        sessionStorage.setItem('boletaPeriodo', JSON.stringify(periodoConfig));
        window.location.href = 'subir.html';
    });
});