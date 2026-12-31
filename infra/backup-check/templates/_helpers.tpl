{{- define "backup-check.labels" -}}
app.kubernetes.io/name: backup-check
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end -}}
{{- define "backup-check.containerSecurity" -}}
allowPrivilegeEscalation: false
readOnlyRootFilesystem: true
capabilities: {drop: [ALL]}
{{- end -}}
{{- define "backup-check.freshnessPod" -}}
metadata:
  labels: {{- include "backup-check.labels" . | nindent 4 }}
spec:
  serviceAccountName: backup-check
  restartPolicy: Never
  securityContext: {runAsNonRoot: true, runAsUser: 65534, runAsGroup: 65534, seccompProfile: {type: RuntimeDefault}}
  containers:
    - name: freshness
      image: {{ .Values.kubectlImage | quote }}
      securityContext: {{- include "backup-check.containerSecurity" . | nindent 8 }}
      resources: {{- toYaml .Values.resources | nindent 8 }}
      env:
        - {name: HOME, value: /tmp}
        - {name: NAMESPACE, value: {{ .Release.Namespace | quote }}}
        - {name: MAX_AGE_HOURS, value: {{ .Values.freshness.maxAgeHours | quote }}}
        - name: CLUSTERS
          value: {{ range $i, $db := .Values.restore.databases }}{{ if $i }} {{ end }}{{ $db.cluster }}{{ end }}
        # Each entry is `cronjob:days`.
        - name: JOBS
          value: "{{ range .Values.restore.databases }}restore-check-{{ .name }}:{{ $.Values.freshness.maxRestoreAgeDays }} {{ end }}{{ range .Values.freshness.otherJobs }}{{ .cronjob }}:{{ .maxAgeDays }} {{ end }}"
      command: ["/bin/sh", "-c"]
      args:
        - |
          {{- .Files.Get "files/freshness.sh" | nindent 10 }}
      volumeMounts:
        - {name: tmp, mountPath: /tmp}
  volumes:
    - {name: tmp, emptyDir: {}}
{{- end -}}
